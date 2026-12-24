[CmdletBinding()]
param(
    [string]$InstallDir = '',
    [string]$Lang = 'c_en',
    [string]$ServerId = '',
    [string]$RoleId = '',
    [string]$Udid = '',
    [string[]]$PoolIds = @('2001', '3001', '1001', '1002', '4001'),
    [switch]$UseLocalRole
)

$ErrorActionPreference = 'Stop'

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Security, System.Net.Http

$Servers = @{
    '976' = [PSCustomObject]@{ Id = '976'; Region = 'asia'; Label = 'Asia';          Offset = '28800' }
    '977' = [PSCustomObject]@{ Id = '977'; Region = 'hmt';  Label = 'TW/HK/MO';      Offset = '28800' }
    '978' = [PSCustomObject]@{ Id = '978'; Region = 'eu';   Label = 'Europe';        Offset = '3600' }
    '979' = [PSCustomObject]@{ Id = '979'; Region = 'na';   Label = 'North America'; Offset = '-18000' }
}

$BannerTitles = @{
    '2001' = 'Limited-Time Repertoire'
    '3001' = 'Limited-Time Monologue'
    '1001' = 'Standard Repertoire'
    '1002' = 'Standard Monologue'
    '4001' = 'Debut Performance'
}

$PassportBaseUri = 'https://login.elementagames.com/v3/'
$ServerKeySpki   = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEkd8yy112w3su3dipez5r14KmsZ1U7Yz4lWB6KOwQgbSg5i2/c6c1qwPaVvNngZq5TNw6itYAlIn7U5MrLcT5GQ=='
$RedirectSecret  = 'x8flJNZFMnUbEoJtueR2cyr0ytNEfs7h'
$HistoryRoute    = '/server/index.php/gacha/get_list'

if (-not ('SpExport.Crypto' -as [type])) {
    Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace SpExport
{
    public static class Crypto
    {
        private static readonly byte[] EcAlgOid = { 0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01 };
        private static readonly byte[] P256Oid  = { 0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07 };

        private static int ReadDerLength(BinaryReader r)
        {
            byte b = r.ReadByte();
            if ((b & 0x80) == 0) return b;
            int count = b & 0x7F;
            if (count == 0 || count > 2) throw new CryptographicException("Unsupported DER length.");
            int len = 0;
            for (int i = 0; i < count; i++)
            {
                len = (len << 8) | r.ReadByte();
            }
            return len;
        }

        private static ECPoint ParseSpki(byte[] spki)
        {
            using (var ms = new MemoryStream(spki, false))
            using (var r = new BinaryReader(ms))
            {
                if (r.ReadByte() != 0x30) throw new CryptographicException("Invalid SPKI.");
                ReadDerLength(r);
                if (r.ReadByte() != 0x30) throw new CryptographicException("Invalid SPKI algorithm.");
                ms.Seek(ReadDerLength(r), SeekOrigin.Current);
                if (r.ReadByte() != 0x03 || ReadDerLength(r) != 66 || r.ReadByte() != 0x00 || r.ReadByte() != 0x04)
                {
                    throw new CryptographicException("Invalid P-256 public key.");
                }
                return new ECPoint { X = r.ReadBytes(32), Y = r.ReadBytes(32) };
            }
        }

        private static byte[] Pad32(byte[] src)
        {
            if (src.Length == 32) return src;
            var dst = new byte[32];
            Buffer.BlockCopy(src, Math.Max(0, src.Length - 32), dst, Math.Max(0, 32 - src.Length), Math.Min(32, src.Length));
            return dst;
        }

        private static byte[] BuildSpki(ECPoint pt)
        {
            int algLen = EcAlgOid.Length + P256Oid.Length;
            int bodyLen = 2 + algLen + 2 + 66;
            using (var ms = new MemoryStream(2 + bodyLen))
            using (var w = new BinaryWriter(ms))
            {
                w.Write((byte)0x30);
                w.Write((byte)bodyLen);
                w.Write((byte)0x30);
                w.Write((byte)algLen);
                w.Write(EcAlgOid);
                w.Write(P256Oid);
                w.Write((byte)0x03);
                w.Write((byte)66);
                w.Write((byte)0x00);
                w.Write((byte)0x04);
                w.Write(Pad32(pt.X));
                w.Write(Pad32(pt.Y));
                return ms.ToArray();
            }
        }

        public static byte[] DeriveSessionKey(string peerSpkiB64, out string ephemeralSpkiB64)
        {
            var peerParams = new ECParameters
            {
                Curve = ECCurve.NamedCurves.nistP256,
                Q = ParseSpki(Convert.FromBase64String(peerSpkiB64))
            };
            using (var peer = ECDiffieHellman.Create(peerParams))
            using (var local = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256))
            {
                ephemeralSpkiB64 = Convert.ToBase64String(BuildSpki(local.ExportParameters(false).Q));
                return local.DeriveKeyFromHash(peer.PublicKey, HashAlgorithmName.SHA256);
            }
        }

        public static byte[] SealGcm(byte[] key, byte[] plaintext)
        {
            var nonce = new byte[12];
            using (var rng = RandomNumberGenerator.Create())
            {
                rng.GetBytes(nonce);
            }

            using (var aes = Aes.Create())
            {
                aes.Key = key;
                aes.Mode = CipherMode.ECB;
                aes.Padding = PaddingMode.None;
                using (var ecb = aes.CreateEncryptor())
                {
                    byte[] h = new byte[16];
                    byte[] j0 = new byte[16];
                    byte[] s0 = new byte[16];
                    ecb.TransformBlock(new byte[16], 0, 16, h, 0);
                    Buffer.BlockCopy(nonce, 0, j0, 0, 12);
                    j0[15] = 1;
                    ecb.TransformBlock(j0, 0, 16, s0, 0);

                    var ctr = (byte[])j0.Clone();
                    IncCtr32(ctr);
                    byte[] cipher = Gctr(ecb, ctr, plaintext);
                    byte[] tag = Ghash(h, cipher);
                    Xor16(tag, s0);

                    var output = new byte[12 + cipher.Length + 16];
                    Buffer.BlockCopy(nonce, 0, output, 0, 12);
                    Buffer.BlockCopy(cipher, 0, output, 12, cipher.Length);
                    Buffer.BlockCopy(tag, 0, output, 12 + cipher.Length, 16);
                    return output;
                }
            }
        }

        public static byte[] OpenGcm(byte[] key, byte[] packed)
        {
            if (packed == null || packed.Length < 28)
            {
                throw new CryptographicException("Invalid GCM payload.");
            }
            int cLen = packed.Length - 28;
            byte[] nonce = new byte[12];
            byte[] cipher = new byte[cLen];
            byte[] tag = new byte[16];
            Buffer.BlockCopy(packed, 0, nonce, 0, 12);
            Buffer.BlockCopy(packed, 12, cipher, 0, cLen);
            Buffer.BlockCopy(packed, 12 + cLen, tag, 0, 16);

            using (var aes = Aes.Create())
            {
                aes.Key = key;
                aes.Mode = CipherMode.ECB;
                aes.Padding = PaddingMode.None;
                using (var ecb = aes.CreateEncryptor())
                {
                    byte[] h = new byte[16];
                    byte[] j0 = new byte[16];
                    byte[] s0 = new byte[16];
                    ecb.TransformBlock(new byte[16], 0, 16, h, 0);
                    Buffer.BlockCopy(nonce, 0, j0, 0, 12);
                    j0[15] = 1;
                    ecb.TransformBlock(j0, 0, 16, s0, 0);

                    byte[] expected = Ghash(h, cipher);
                    Xor16(expected, s0);
                    int diff = 0;
                    for (int i = 0; i < 16; i++) diff |= tag[i] ^ expected[i];
                    if (diff != 0) throw new CryptographicException("GCM tag mismatch.");

                    var ctr = (byte[])j0.Clone();
                    IncCtr32(ctr);
                    return Gctr(ecb, ctr, cipher);
                }
            }
        }

        private static byte[] Gctr(ICryptoTransform ecb, byte[] ctr, byte[] data)
        {
            var output = new byte[data.Length];
            var mask = new byte[16];
            for (int i = 0; i < data.Length; i += 16)
            {
                ecb.TransformBlock(ctr, 0, 16, mask, 0);
                int take = Math.Min(16, data.Length - i);
                for (int j = 0; j < take; j++) output[i + j] = (byte)(data[i + j] ^ mask[j]);
                IncCtr32(ctr);
            }
            return output;
        }

        private static byte[] Ghash(byte[] h, byte[] data)
        {
            byte[] acc = new byte[16];
            byte[] blk = new byte[16];
            for (int i = 0; i < data.Length; i += 16)
            {
                Array.Clear(blk, 0, 16);
                Buffer.BlockCopy(data, i, blk, 0, Math.Min(16, data.Length - i));
                Xor16(acc, blk);
                MulGf128(acc, h);
            }
            Array.Clear(blk, 0, 16);
            ulong bits = (ulong)data.Length * 8UL;
            for (int i = 0; i < 8; i++) blk[15 - i] = (byte)(bits >> (i * 8));
            Xor16(acc, blk);
            MulGf128(acc, h);
            return acc;
        }

        private static void MulGf128(byte[] x, byte[] y)
        {
            byte[] z = new byte[16];
            byte[] v = (byte[])y.Clone();
            for (int b = 0; b < 16; b++)
            {
                for (int bit = 7; bit >= 0; bit--)
                {
                    if (((x[b] >> bit) & 1) != 0) Xor16(z, v);
                    bool lsb = (v[15] & 1) != 0;
                    for (int k = 15; k > 0; k--) v[k] = (byte)((v[k] >> 1) | ((v[k - 1] & 1) << 7));
                    v[0] >>= 1;
                    if (lsb) v[0] ^= 0xE1;
                }
            }
            Buffer.BlockCopy(z, 0, x, 0, 16);
        }

        private static void IncCtr32(byte[] c)
        {
            for (int i = 15; i >= 12 && ++c[i] == 0; i--) { }
        }

        private static void Xor16(byte[] dst, byte[] src)
        {
            for (int i = 0; i < 16; i++) dst[i] ^= src[i];
        }
    }

    public static class MmkvStore
    {
        private static readonly uint[] CrcTable = BuildCrcTable();

        private static uint[] BuildCrcTable()
        {
            var t = new uint[256];
            for (uint i = 0; i < 256; i++)
            {
                uint c = i;
                for (int b = 0; b < 8; b++)
                {
                    c = (c & 1u) != 0 ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
                }
                t[i] = c;
            }
            return t;
        }

        private static uint Crc32(byte[] buf, int offset, int len)
        {
            uint c = 0xFFFFFFFFu;
            for (int i = offset; i < offset + len; i++)
            {
                c = CrcTable[(c ^ buf[i]) & 0xFFu] ^ (c >> 8);
            }
            return ~c;
        }

        public static byte[] ReadShared(string path)
        {
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var ms = new MemoryStream())
            {
                fs.CopyTo(ms);
                return ms.ToArray();
            }
        }

        private static bool ReadVarUInt(BinaryReader r, long limit, out uint val)
        {
            val = 0;
            for (int shift = 0; r.BaseStream.Position < limit && shift < 35; shift += 7)
            {
                byte b = r.ReadByte();
                val |= (uint)(b & 0x7F) << shift;
                if ((b & 0x80) == 0) return true;
            }
            return false;
        }

        private static long PayloadEnd(byte[] kv, byte[] crc)
        {
            if (crc != null && crc.Length >= 36)
            {
                using (var ms = new MemoryStream(crc, false))
                using (var br = new BinaryReader(ms))
                {
                    uint crcA = br.ReadUInt32();
                    uint ver = br.ReadUInt32();
                    if (ver >= 4u)
                    {
                        ms.Position = 28;
                        uint sizeA = br.ReadUInt32();
                        var slots = new List<KeyValuePair<uint, uint>> { new KeyValuePair<uint, uint>(sizeA, crcA) };
                        if (crc.Length >= 40)
                        {
                            slots.Add(new KeyValuePair<uint, uint>(br.ReadUInt32(), br.ReadUInt32()));
                        }
                        foreach (var s in slots)
                        {
                            if (s.Key > 0 && 4L + s.Key <= kv.Length && Crc32(kv, 4, (int)s.Key) == s.Value)
                            {
                                return 4L + s.Key;
                            }
                        }
                    }
                }
            }
            uint declared = BitConverter.ToUInt32(kv, 0);
            return (declared > 0 && 4L + declared <= kv.Length) ? 4L + declared : kv.Length;
        }

        public static Dictionary<string, byte[]> Load(string dataPath, string crcPath)
        {
            byte[] kv = ReadShared(dataPath);
            byte[] crc = File.Exists(crcPath) ? ReadShared(crcPath) : null;
            var entries = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            if (kv.Length < 8) return entries;

            long end = PayloadEnd(kv, crc);
            using (var ms = new MemoryStream(kv, false))
            using (var br = new BinaryReader(ms))
            {
                ms.Position = 4;
                uint seq;
                if (!ReadVarUInt(br, end, out seq)) return entries;

                while (ms.Position < end)
                {
                    uint kLen, vLen;
                    if (!ReadVarUInt(br, end, out kLen) || kLen == 0 || kLen > (uint)(end - ms.Position)) break;
                    string key = Encoding.UTF8.GetString(br.ReadBytes((int)kLen));
                    if (!ReadVarUInt(br, end, out vLen) || vLen > (uint)(end - ms.Position)) break;
                    if (vLen == 0) entries.Remove(key);
                    else entries[key] = br.ReadBytes((int)vLen);
                }
            }
            return entries;
        }

        public static string ReadString(Dictionary<string, byte[]> entries, string key)
        {
            byte[] raw;
            if (!entries.TryGetValue(key, out raw) || raw == null || raw.Length == 0) return string.Empty;
            using (var ms = new MemoryStream(raw, false))
            using (var br = new BinaryReader(ms))
            {
                uint len;
                if (!ReadVarUInt(br, raw.Length, out len) || len == 0 || len > (uint)(raw.Length - ms.Position)) return string.Empty;
                return Encoding.UTF8.GetString(br.ReadBytes((int)len));
            }
        }
    }
}
'@
}

function Unprotect-AccountBlob($DpapiBytes, $CipherBase64) {
    $secret = [Security.Cryptography.ProtectedData]::Unprotect($DpapiBytes, $null, 'CurrentUser')
    $hash = [Security.Cryptography.SHA256]::Create().ComputeHash($secret)
    $hex = ($hash | ForEach-Object { $_.ToString('x2') }) -join ''

    $cipher = [Convert]::FromBase64String($CipherBase64)
    $aes = [Security.Cryptography.Aes]::Create()
    $aes.Mode = 'CBC'
    $aes.Padding = 'PKCS7'
    $aes.Key = [Text.Encoding]::ASCII.GetBytes($hex.Substring(0, 24))
    $aes.IV  = [Text.Encoding]::ASCII.GetBytes($hex.Substring(24, 16))
    $dec = $aes.CreateDecryptor()
    [Text.Encoding]::UTF8.GetString($dec.TransformFinalBlock($cipher, 0, $cipher.Length))
}

function Get-Md5Hex($Text) {
    $bytes = [Security.Cryptography.MD5]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($Text))
    ($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
}

function Get-DeviceUdid($Override) {
    if ($Override) { return $Override.Trim() }

    $paths = @(
        'HKCU:\Software\Happyelements\SilverPalaceLauncherGlobal',
        'HKLM:\Software\Happyelements\SilverPalaceLauncherGlobal',
        'HKLM:\Software\WOW6432Node\Happyelements\SilverPalaceLauncherGlobal',
        'HKCU:\Software\Happyelements\*',
        'HKLM:\Software\Happyelements\*',
        'HKLM:\Software\WOW6432Node\Happyelements\*'
    )
    foreach ($p in $paths) {
        $val = Get-ItemProperty -Path $p -Name DeviceUDID -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty DeviceUDID -ErrorAction SilentlyContinue |
            Where-Object { $_ } |
            Select-Object -First 1
        if ($val) { return [string]$val }
    }
    return ''
}

function Test-SdkDir($Dir) {
    $Dir -and
    (Test-Path (Join-Path $Dir 'HeSDK') -PathType Leaf) -and
    (Test-Path (Join-Path $Dir 'HeSDK.crc') -PathType Leaf) -and
    (Test-Path (Join-Path $Dir '.kv_mk.bin') -PathType Leaf)
}

function Find-SdkDirs($ExplicitDir) {
    $offsets = @('', 'Saved\HeSDKGlobal\Data', 'SilverPalace\Saved\HeSDKGlobal\Data', 'Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data')

    if ($ExplicitDir) {
        if (-not (Test-Path $ExplicitDir -PathType Container)) { throw "InstallDir does not exist: $ExplicitDir" }
        $base = (Resolve-Path $ExplicitDir).Path
        foreach ($rel in $offsets) {
            $d = if ($rel) { Join-Path $base $rel } else { $base }
            if (Test-SdkDir $d) { return @($d) }
        }
        return @(Get-ChildItem $base -Filter 'HeSDK' -File -Recurse -Depth 6 -ErrorAction SilentlyContinue |
            ForEach-Object { $_.DirectoryName } |
            Where-Object { Test-SdkDir $_ } |
            Select-Object -Unique)
    }

    $roots = @()

    if ($env:APPDATA) {
        Get-ChildItem "$env:APPDATA\SilverPalaceLauncher*" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $conf = Join-Path $_.FullName 'game_install_binding.conf.dat'
            if (Test-Path $conf) {
                $raw = Get-Content $conf -Raw
                foreach ($m in [regex]::Matches($raw, '([A-Za-z]:(?:\\\\|\\|/)[^"\r\n<>|*?\x00-\x1F]+)')) {
                    $p = ($m.Groups[1].Value -replace '\\\\', '\' -replace '\\/', '\' -replace '/', '\').Trim()
                    if (Test-Path $p -PathType Container) { $roots += $p }
                }
            }
        }
    }
    if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA 'SilverPalace') }

    $hits = foreach ($r in ($roots | Select-Object -Unique)) {
        foreach ($rel in $offsets) {
            $d = if ($rel) { Join-Path $r $rel } else { $r }
            if (Test-SdkDir $d) { $d }
        }
    }
    if ($hits) { return @($hits | Select-Object -Unique) }

    $regRoots = @(
        'HKCU:\Software\Happyelements\*',
        'HKLM:\Software\Happyelements\*',
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    Get-ItemProperty $regRoots -ErrorAction SilentlyContinue |
        Where-Object { $_.PSChildName -match 'Silver\s*Palace' -or $_.DisplayName -match 'Silver\s*Palace' } |
        ForEach-Object {
            foreach ($prop in @('InstallLocation', 'DisplayIcon', 'UninstallString')) {
                $v = $_.$prop
                if (-not $v) { continue }
                $clean = ($v -replace '^"([^"]+)".*$', '$1' -replace ',\s*-?\d+$', '').Trim()
                if ($clean -match '\.exe') { $clean = $clean -replace '(?i)\.exe.*$', '.exe' }
                if (Test-Path $clean -PathType Leaf) { $clean = Split-Path $clean -Parent }
                if ($clean -and (Test-Path $clean -PathType Container)) { $roots += $clean }
            }
        }

    Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -match '^[A-Z]:\\$' } | ForEach-Object {
        foreach ($sub in @('', 'Program Files', 'Program Files (x86)', 'Games')) {
            $parent = Join-Path $_.Root $sub
            if (Test-Path $parent) {
                Get-ChildItem $parent -Filter '*Silver*Palace*' -Directory -ErrorAction SilentlyContinue | ForEach-Object {
                    $roots += $_.FullName
                }
            }
        }
    }

    $hits = foreach ($r in ($roots | Select-Object -Unique)) {
        foreach ($rel in $offsets) {
            $d = if ($rel) { Join-Path $r $rel } else { $r }
            if (Test-SdkDir $d) { $d }
        }
    }
    if ($hits) { return @($hits | Select-Object -Unique) }

    Get-Process 'SilverPalace*' -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Path) { $roots += (Split-Path (Split-Path $_.Path -Parent) -Parent) }
    }

    $safeRoots = $roots | Where-Object { $_ -and $_ -notmatch '^[A-Za-z]:\\?$' -and $_ -notmatch '^[A-Za-z]:\\(Program Files( \(x86\))?|Games|Users|Windows)$' } | Select-Object -Unique
    @(foreach ($r in $safeRoots) {
        if (Test-Path $r) {
            Get-ChildItem $r -Filter 'HeSDK' -File -Recurse -Depth 5 -ErrorAction SilentlyContinue |
                ForEach-Object { $_.DirectoryName } |
                Where-Object { Test-SdkDir $_ }
        }
    }) | Select-Object -Unique
}

function Read-GameSession($ExplicitDir, $ExplicitUdid) {
    $deviceUdid = Get-DeviceUdid $ExplicitUdid
    if (-not $deviceUdid) { throw 'DeviceUDID was not found in the registry. Supply -Udid or launch the game launcher.' }

    $dirs = Find-SdkDirs $ExplicitDir |
        ForEach-Object { Get-Item (Join-Path $_ 'HeSDK') } |
        Sort-Object LastWriteTimeUtc -Descending |
        ForEach-Object { $_.DirectoryName }

    if (-not $dirs) { throw 'No local Silver Palace login session found. Sign in to the game first or supply -InstallDir.' }

    $lastError = ''
    foreach ($dir in $dirs) {
        try {
            $entries = [SpExport.MmkvStore]::Load((Join-Path $dir 'HeSDK'), (Join-Path $dir 'HeSDK.crc'))
            $oneKey = [SpExport.MmkvStore]::ReadString($entries, 'HeSDKAccount.HeSDKUserInfo_onekey')
            if (-not $oneKey) { continue }

            $mk = [SpExport.MmkvStore]::ReadShared((Join-Path $dir '.kv_mk.bin'))
            $account = (Unprotect-AccountBlob $mk $oneKey) | ConvertFrom-Json
            if (-not $account.ChannelToken -or -not $account.HeiToken) {
                $lastError = "Missing login tokens in $dir."
                continue
            }

            $ver = [SpExport.MmkvStore]::ReadString($entries, 'HeSDKMetaInfo.LastVersion')
            return [PSCustomObject]@{
                Account     = $account
                Udid        = $deviceUdid
                Channel     = if ($account.ChannelName) { [string]$account.ChannelName } else { 'email' }
                GameVersion = if ($ver) { $ver } else { '1.0.1.16' }
                RoleId      = [SpExport.MmkvStore]::ReadString($entries, 'HeSDKUserInfo.HeSDKGameRoleId')
                ServerId    = [SpExport.MmkvStore]::ReadString($entries, 'HeSDKUserInfo.HeSDKGameServerId')
                UserId      = [SpExport.MmkvStore]::ReadString($entries, 'HeSDKUserInfo.HeSDKGameUserId')
            }
        } catch {
            $lastError = $_.Exception.Message
        }
    }

    if ($lastError) { throw "Failed to load a valid local session: $lastError" }
    throw 'No local Silver Palace login session contained valid tokens. Launch the game and sign in again.'
}

function Send-Http($Client, $Method, $Url, $Headers = @{}, $JsonBody = $null) {
    $req = New-Object Net.Http.HttpRequestMessage($Method, $Url)
    try {
        foreach ($k in $Headers.Keys) { [void]$req.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
        if ($Method -notin @('GET', 'HEAD') -and $JsonBody) {
            $req.Content = New-Object Net.Http.StringContent($JsonBody, [Text.Encoding]::UTF8, 'application/json')
        }
        $res = $Client.SendAsync($req).GetAwaiter().GetResult()
        try {
            $retrySec = 0
            if ($res.Headers.RetryAfter -and $res.Headers.RetryAfter.Delta.HasValue) {
                $retrySec = [int][Math]::Ceiling($res.Headers.RetryAfter.Delta.Value.TotalSeconds)
            } elseif ($res.Headers.RetryAfter -and $res.Headers.RetryAfter.Date.HasValue) {
                $retrySec = [int][Math]::Ceiling(($res.Headers.RetryAfter.Date.Value - [DateTimeOffset]::UtcNow).TotalSeconds)
            }
            return [PSCustomObject]@{
                Status     = [int]$res.StatusCode
                Body       = $res.Content.ReadAsStringAsync().GetAwaiter().GetResult()
                RetryAfter = [Math]::Max(0, $retrySec)
            }
        } finally { $res.Dispose() }
    } finally { $req.Dispose() }
}

function Invoke-Passport($Client, $Route, $Payload, $Session) {
    $plain = [Text.Encoding]::UTF8.GetBytes(($Payload | ConvertTo-Json -Compress))
    $uri = $PassportBaseUri + $Route

    for ($attempt = 1; $attempt -le 3; $attempt++) {
        $ephPub = ''
        $key = [SpExport.Crypto]::DeriveSessionKey($ServerKeySpki, [ref]$ephPub)
        $sealed = [Convert]::ToBase64String([SpExport.Crypto]::SealGcm($key, $plain))

        $headers = @{
            'Lys-Client-Pub'            = $ephPub
            'Lys-DcAppId'               = 'silver_pcen_prod'
            'Lys-PageSource'            = 'login'
            'Lys-Service'               = 'app'
            'Lys-SessionId'             = [Guid]::NewGuid().ToString('N')
            'Lys-TraceId'               = [Guid]::NewGuid().ToString('N')
            'lys-request-base64encoded' = 'true'
            'sdk-appid'                 = 'silver'
            'sdk-channelname'           = $Session.Channel
            'sdk-gameversion'           = $Session.GameVersion
            'sdk-platform'              = 'windows'
            'sdk-udid'                  = $Session.Udid
        }

        try {
            $res = Send-Http $Client 'POST' $uri $headers $sealed
            if ($res.Status -eq 429 -or $res.Status -ge 500) {
                if ($attempt -lt 3) {
                    Start-Sleep -Seconds $(if ($res.RetryAfter -gt 0) { $res.RetryAfter } else { $attempt })
                    continue
                }
                throw "Passport HTTP $($res.Status)"
            }
            if ($res.Status -lt 200 -or $res.Status -ge 300) { throw "Passport HTTP $($res.Status): $($res.Body)" }

            $env = $res.Body | ConvertFrom-Json
            if ($null -eq $env.code -or [int]$env.code -ne 0) {
                return [PSCustomObject]@{
                    Code    = if ($null -ne $env.code) { [int]$env.code } else { -1 }
                    Message = [string]$env.message
                    Data    = $null
                }
            }

            $opened = [SpExport.Crypto]::OpenGcm($key, [Convert]::FromBase64String($env.data))
            return [PSCustomObject]@{
                Code    = 0
                Message = ''
                Data    = ([Text.Encoding]::UTF8.GetString($opened) | ConvertFrom-Json)
            }
        } catch [Net.Http.HttpRequestException], [Threading.Tasks.TaskCanceledException] {
            if ($attempt -eq 3) { throw }
            Start-Sleep -Seconds $attempt
        }
    }
}

function Format-Ts([int64]$Ts) {
    if ($Ts -le 0) { return '-' }
    $dto = if ($Ts -gt 100000000000) { [DateTimeOffset]::FromUnixTimeMilliseconds($Ts) } else { [DateTimeOffset]::FromUnixTimeSeconds($Ts) }
    $dto.ToLocalTime().ToString('yyyy-MM-dd HH:mm')
}

function Resolve-Character($Client, $Session, $PreferredServerId, $PreferredRoleId, [switch]$LocalOnly) {
    $roleUid = $Session.RoleId
    $srvId = $Session.ServerId
    $userId = if ($Session.UserId) { $Session.UserId } else { [string]$Session.Account.SdkUid }

    if ($LocalOnly) {
        if (-not $srvId) { $srvId = [string]$Session.Account.ServerId }
        if (-not $Servers.ContainsKey($srvId)) { throw "Unsupported server ID '$srvId'." }
        if (-not $roleUid -or -not $userId) { throw 'Missing roleId or userId in local session.' }
        return [PSCustomObject]@{ RoleId = $roleUid; UserId = $userId; Server = $Servers[$srvId] }
    }

    $query = Invoke-Passport $Client 'api/v3/passport/role/query' @{
        channelToken   = [string]$Session.Account.ChannelToken
        heiToken       = [string]$Session.Account.HeiToken
        roleQueryScope = 'AUTO_ASSOCIATED'
    } $Session

    $roles = @()
    if ($query.Code -eq 0 -and $query.Data.list) {
        $roles = @(
            $query.Data.list |
                Where-Object { $_.appId -eq 'silver' -and $_.roleUid } |
                Group-Object { "$($_.serverId):$($_.roleUid)" } |
                ForEach-Object { $_.Group | Sort-Object { [int64]$_.updatedAt } -Descending | Select-Object -First 1 } |
                Sort-Object @(
                    @{ Expression = { [string]$_.serverId -eq $Session.ServerId -and [string]$_.roleUid -eq $Session.RoleId }; Descending = $true },
                    @{ Expression = { [string]$_.serverId -eq $Session.ServerId }; Descending = $true },
                    @{ Expression = { [int64]$_.updatedAt }; Descending = $true }
                )
        )
    }

    if ($roles.Count -gt 0) {
        $matched = $roles
        if ($PreferredServerId) { $matched = @($matched | Where-Object { [string]$_.serverId -eq $PreferredServerId }) }
        if ($PreferredRoleId)   { $matched = @($matched | Where-Object { [string]$_.roleUid -eq $PreferredRoleId }) }
        if ($matched.Count -eq 0) { throw "No character matched ServerId='$PreferredServerId' RoleId='$PreferredRoleId'." }

        $pick = 0
        if ($matched.Count -gt 1) {
            $table = for ($i = 0; $i -lt $matched.Count; $i++) {
                $r = $matched[$i]
                $sid = [string]$r.serverId
                [PSCustomObject]@{
                    Index      = $i + 1
                    Server     = if ($r.serverName) { $r.serverName } elseif ($Servers.ContainsKey($sid)) { $Servers[$sid].Label } else { $sid }
                    ServerId   = $sid
                    RoleUid    = $r.roleUid
                    RoleName   = $r.roleName
                    LastActive = Format-Ts ([int64]$r.updatedAt)
                }
            }
            Write-Host (($table | Format-Table -AutoSize | Out-String).TrimEnd()) -ForegroundColor Cyan

            $canPrompt = [Environment]::UserInteractive -and
                ($Host.Name -in @('ConsoleHost', 'Visual Studio Code Host', 'Windows PowerShell ISE Host')) -and
                $(try { -not [Console]::IsInputRedirected } catch { $true })

            if ($canPrompt) {
                $pick = -1
                while ($pick -lt 0) {
                    $ans = Read-Host "Choose Index 1..$($matched.Count) [1]"
                    if (-not $ans) { $pick = 0 }
                    elseif ($ans -match '^\s*(\d+)\s*$' -and [int]$Matches[1] -ge 1 -and [int]$Matches[1] -le $matched.Count) {
                        $pick = [int]$Matches[1] - 1
                    }
                }
            } else {
                Write-Warning "Multiple characters found; auto-selected $($matched[0].serverId):$($matched[0].roleUid) ($($matched[0].roleName))."
            }
        }

        $selected = $matched[$pick]
        $roleUid = [string]$selected.roleUid
        $srvId = [string]$selected.serverId
        if ($selected.sdkUid) { $userId = [string]$selected.sdkUid }
    } elseif (-not $srvId) {
        $srvId = [string]$Session.Account.ServerId
    }

    if (-not $Servers.ContainsKey($srvId)) { throw "Unsupported server ID '$srvId'." }
    if (-not $roleUid -or -not $userId) { throw 'Missing roleId or userId in local session.' }

    [PSCustomObject]@{ RoleId = $roleUid; UserId = $userId; Server = $Servers[$srvId] }
}

function Request-BannerToken($Client, $GachaHost, $PoolId, $Lang, $Character, $Session) {
    $auth = Invoke-Passport $Client 'api/v3/passport/authorize' @{
        channelName  = $Session.Channel
        channelToken = [string]$Session.Account.ChannelToken
        heiToken     = [string]$Session.Account.HeiToken
        udid         = $Session.Udid
    } $Session

    if ($auth.Code -ne 0) {
        throw [UnauthorizedAccessException]::new("Passport authorization failed ($($auth.Code): $($auth.Message)). Sign in to the game client again.")
    }
    if (-not $auth.Data.ticket) { throw 'Passport authorize response did not include a ticket.' }

    $rawParams = @{
        timestamp  = [string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
        pool_id    = $PoolId
        region     = $Character.Server.Region
        role_id    = $Character.RoleId
        world_id   = $Character.Server.Id
        user_id    = $Character.UserId
        timeoffset = $Character.Server.Offset
        ticket     = [string]$auth.Data.ticket
        udid       = $Session.Udid
        lang       = $Lang
        packtype   = 'release'
        inapp      = '1'
    }
    $qs = ($rawParams.Keys | Sort-Object | ForEach-Object { "$_=$([Uri]::EscapeDataString($rawParams[$_]))" }) -join '&'
    $sign = Get-Md5Hex ($qs + $RedirectSecret)
    $url = "https://${GachaHost}/gacha/redirect?${qs}&sign=${sign}"

    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            $res = Send-Http $Client 'GET' $url
            if ($res.Status -eq 429 -or $res.Status -ge 500) {
                if ($attempt -lt 3) { Start-Sleep -Seconds $(if ($res.RetryAfter -gt 0) { $res.RetryAfter } else { $attempt }); continue }
                throw "Redirect HTTP $($res.Status)"
            }
            if ($res.Status -lt 200 -or $res.Status -ge 300) { throw "Redirect HTTP $($res.Status)" }

            if ($res.Body -notmatch 'GACHA_ACCESS_TOKEN\s*=\s*[''"]([^''"]+)[''"]') {
                throw 'Missing GACHA_ACCESS_TOKEN in redirect page.'
            }
            $token = $Matches[1]

            $listUrl = "https://${GachaHost}${HistoryRoute}"
            if ($res.Body -match 'GACHA_LIST_URL\s*=\s*[''"]([^''"]+)[''"]') {
                $rawUrl = $Matches[1].Trim()
                if ($rawUrl -match '^https?://') { $listUrl = $rawUrl }
                elseif ($rawUrl.StartsWith('/')) { $listUrl = "https://${GachaHost}${rawUrl}" }
                else { $listUrl = "https://${GachaHost}/${rawUrl}" }
            }

            return [PSCustomObject]@{ Token = $token; ListUrl = $listUrl }
        } catch [Net.Http.HttpRequestException], [Threading.Tasks.TaskCanceledException] {
            if ($attempt -eq 3) { throw }
            Start-Sleep -Seconds $attempt
        }
    }
}

function Export-Banner($Client, $Session, $Character, $PoolId, $FallbackTitle, $Lang, $Pace) {
    $hostName = "pd-release-$($Character.Server.Region)-gacha.silverpalacegame.com"
    $authInfo = Request-BannerToken $Client $hostName $PoolId $Lang $Character $Session
    $headers = @{ Authorization = "Bearer $($authInfo.Token)" }
    $listUrl = $authInfo.ListUrl

    Start-Sleep -Milliseconds $Pace.Ms

    $records = New-Object Collections.Generic.List[object]
    $page = 1
    $totalPages = 1
    $cursor = ''
    $resolvedName = ''
    $incomplete = $false
    $refreshed = $false
    $noData = $false

    try {
        while ($true) {
            $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            $sep = if ($listUrl.Contains('?')) { '&' } else { '?' }
            $url = "${listUrl}${sep}page=${page}&cursor=$([Uri]::EscapeDataString($cursor))&t=${t}"

            $payload = $null
            for ($attempt = 1; $attempt -le 6; $attempt++) {
                $throttled = $false
                $retryMs = 0
                $errDetail = ''
                try {
                    $res = Send-Http $Client 'GET' $url $headers

                    if ($res.Status -in 401, 403) {
                        if (-not $refreshed) {
                            $authInfo = Request-BannerToken $Client $hostName $PoolId $Lang $Character $Session
                            $headers = @{ Authorization = "Bearer $($authInfo.Token)" }
                            $listUrl = $authInfo.ListUrl
                            $refreshed = $true
                            $attempt--
                            Start-Sleep -Milliseconds $Pace.Ms
                            continue
                        }
                        $errDetail = "HTTP $($res.Status)"
                    } elseif ($res.Status -ge 200 -and $res.Status -lt 300) {
                        $json = $res.Body | ConvertFrom-Json
                        if ($null -ne $json.code -and [int]$json.code -eq 0 -and $null -ne $json.data) {
                            $payload = $json.data
                            break
                        }

                        $code = if ($null -ne $json.code) { [int]$json.code } else { -1 }
                        $desc = [string]$json.desc
                        $msg = [string]$json.message
                        $errDetail = if ($desc) { "API $code ($desc)" } else { "API $code" }

                        if ($desc -eq 'no_data') { $noData = $true; break }
                        if ($desc -in @('invalid_lang', 'invalid_params', 'invalid_sign', 'invalid_time')) {
                            throw "Non-retryable error on [$FallbackTitle]: $errDetail"
                        }
                        if ($code -eq -7429 -or $desc -eq 'network_busy') {
                            $throttled = $true
                        } elseif ($desc -in @('gacha_login_expired', 'invalid_ticket') -or "$desc $msg" -match 'token|expired|auth|login|session|invalid|unauthoriz') {
                            if (-not $refreshed) {
                                $authInfo = Request-BannerToken $Client $hostName $PoolId $Lang $Character $Session
                                $headers = @{ Authorization = "Bearer $($authInfo.Token)" }
                                $listUrl = $authInfo.ListUrl
                                $refreshed = $true
                                $attempt--
                                Start-Sleep -Milliseconds $Pace.Ms
                                continue
                            }
                            throw "Authorization error on [$FallbackTitle]: $errDetail"
                        }
                    } else {
                        $errDetail = "HTTP $($res.Status)"
                        if ($res.Status -eq 429) {
                            $throttled = $true
                            if ($res.RetryAfter -gt 0) { $retryMs = $res.RetryAfter * 1000 }
                        }
                    }
                } catch [Net.Http.HttpRequestException], [Threading.Tasks.TaskCanceledException] {
                    $errDetail = $_.Exception.Message
                }

                if ($attempt -eq 6) {
                    Write-Warning "Stopped [$FallbackTitle] at page $page ($errDetail)"
                    $incomplete = $true
                    break
                }

                if ($throttled) { $Pace.Ms = [Math]::Min(1500, $Pace.Ms + 200) }
                $sleepMs = if ($throttled) {
                    if ($retryMs -gt 0) { $retryMs } else { [Math]::Min(20000, 1500 * $attempt) + (Get-Random -Minimum 200 -Maximum 700) }
                } else {
                    [Math]::Min(16000, [int][Math]::Pow(2, $attempt - 1) * 1000) + (Get-Random -Minimum 100 -Maximum 500)
                }

                Write-Progress -Activity "Exporting $FallbackTitle" -Status "Retrying page $page in $([Math]::Round($sleepMs / 1000, 1))s..." -PercentComplete ([int][Math]::Min(100, ($page * 100.0) / $totalPages))
                Start-Sleep -Milliseconds $sleepMs
            }

            if ($noData -or $incomplete -or $null -eq $payload) { break }
            if ($page -eq 1 -and $payload.total_page) { $totalPages = [Math]::Max(1, [int]$payload.total_page) }
            if (-not $payload.log_data) { break }

            $added = 0
            foreach ($row in $payload.log_data) {
                if (-not $row) { continue }
                if (-not $resolvedName -and $row.pool_type_name) { $resolvedName = [string]$row.pool_type_name }

                $rec = [ordered]@{
                    item_name      = [string]$row.item_name
                    item_type_name = [string]$row.item_type_name
                    date           = [string]$row.date
                    level          = [int]$row.level
                }
                if ($row.id)      { $rec['id'] = [string]$row.id }
                if ($row.item_id) { $rec['item_id'] = [string]$row.item_id }

                $records.Add([PSCustomObject]$rec)
                $added++
            }
            if ($added -eq 0) { break }

            Write-Progress -Activity "Exporting $FallbackTitle" -Status "Page $page / $totalPages ($($records.Count) pulls)" -PercentComplete ([int][Math]::Min(100, ($page * 100.0) / $totalPages))

            $next = [string]$payload.next_cursor
            if ($page -ge $totalPages -or -not $next) { break }
            $cursor = $next
            $page++
            Start-Sleep -Milliseconds ($Pace.Ms + (Get-Random -Minimum 0 -Maximum 80))
        }
    } finally {
        Write-Progress -Activity "Exporting $FallbackTitle" -Completed
    }

    $records.Reverse()
    [PSCustomObject]@{
        Title      = if ($resolvedName) { $resolvedName } else { $FallbackTitle }
        Pulls      = $records.ToArray()
        Incomplete = $incomplete
        Page       = $page
        TotalPages = $totalPages
    }
}

$requestedPools = @($PoolIds | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique)
if (-not $requestedPools) { throw 'At least one pool ID must be provided.' }

$handler = New-Object Net.Http.HttpClientHandler
$handler.AutomaticDecompression = 'GZip, Deflate'
$client = New-Object Net.Http.HttpClient($handler)
$client.Timeout = [TimeSpan]::FromSeconds(20)

try {
    $session = Read-GameSession $InstallDir $Udid
    $character = Resolve-Character $client $session $ServerId $RoleId -LocalOnly:$UseLocalRole
    Write-Host "Server: $($character.Server.Label) ($($character.Server.Id))  Role: $($character.RoleId)" -ForegroundColor Cyan

    $poolsOut = [ordered]@{}
    $totalPulls = 0
    $incompletePools = @()
    $pace = @{ Ms = 250 }

    for ($i = 0; $i -lt $requestedPools.Count; $i++) {
        if ($i -gt 0) { Start-Sleep -Milliseconds $pace.Ms }

        $poolId = $requestedPools[$i]
        $fallbackTitle = if ($BannerTitles.ContainsKey($poolId)) { $BannerTitles[$poolId] } else { "Pool $poolId" }
        $resolvedTitle = $fallbackTitle
        $pulls = @()

        try {
            $result = Export-Banner $client $session $character $poolId $fallbackTitle $Lang $pace
            $resolvedTitle = $result.Title
            $pulls = @($result.Pulls)
            if ($result.Incomplete) { $incompletePools += "$fallbackTitle ($($result.Page)/$($result.TotalPages))" }
        } catch [UnauthorizedAccessException] {
            throw
        } catch {
            Write-Warning "Skipped [$fallbackTitle]: $($_.Exception.Message)"
            $incompletePools += $fallbackTitle
        }

        Write-Host "  [$resolvedTitle] $($pulls.Count) pull(s)"
        $totalPulls += $pulls.Count
        $poolsOut[$poolId] = [PSCustomObject]@{ name = $resolvedTitle; pulls = @($pulls) }
    }

    $json = [PSCustomObject]@{
        game        = 'silver-palace'
        server_id   = $character.Server.Id
        role_id     = $character.RoleId
        time_offset = [int]$character.Server.Offset
        lang        = $Lang
        exported_at = [DateTimeOffset]::UtcNow.ToString('o')
        total_pulls = $totalPulls
        pools       = $poolsOut
    } | ConvertTo-Json -Depth 8

    if ($PSVersionTable.PSVersion.Major -lt 6) {
        $json = [regex]::Replace($json, '(?<!\\)(?:\\\\)*\\u([0-9a-fA-F]{4})', {
            param($m)
            $code = [Convert]::ToInt32($m.Groups[1].Value, 16)
            if ($code -ge 0x80) { $m.Value.Substring(0, $m.Value.Length - 6) + [char]$code } else { $m.Value }
        })
    }

    Set-Clipboard -Value $json
    Write-Host "`nCopied $totalPulls pull(s) to clipboard." -ForegroundColor Green

    if ($incompletePools) { Write-Warning "Incomplete: $($incompletePools -join ', ')" }
} finally {
    $client.Dispose()
    $handler.Dispose()
}