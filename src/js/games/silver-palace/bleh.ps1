
param(
    [string]$GameDir = '',
    [string]$ServerId = '',
    [switch]$NoVerify
)

$script:Text = @{
    Title             = 'Silver Palace Tools - Import Silver Palace gacha history'
    StepRead          = 'Step 1/3: Reading local Silver Palace login session (Beta 1)'
    StepFetch         = 'Step 2/3: Fetching history tokens for 5 banners'
    StepPaste         = 'Step 3/3: Paste the string into the Gacha Tracker page'
    DataNotFound      = 'Could not find Silver Palace login data (HeSDKGlobal/Data) on this PC.'
    DataNotFoundHint  = 'Make sure you have logged into the game at least once on this PC, or re-run with -GameDir "<game folder>".'
    UdidNotFound      = 'Could not find Silver Palace launcher DeviceUDID in the Windows Registry.'
    SessionError      = 'Failed to read local login session: {0}'
    Account           = 'Account: UID {0}, server {1}'
    RegionUnsupported = 'Server {0} is not supported yet.'
    PoolOk            = 'Captured the key of banner {0} (UID {1}): {2}'
    PoolFail          = 'Failed to fetch token for {0}: {1}'
    NoRecords         = 'no records yet'
    Pages             = '{0}, {1} pages'
    NotVerified       = 'not verified'
    TokenBad          = 'Token {0} failed verification (may have expired).'
    AuthExpired       = 'Game login session is invalid or expired ({0}: {1}). Please launch the game to sign in again, then re-run this script.'
    UnexpectedError   = 'Unexpected error: {0}'
    Support           = 'Please take a screenshot of this window and send it to Silver Palace Tools for help.'
    NoToken           = 'No banner key was captured.'
    RunAgain          = 'Then run the command from the Gacha Tracker page again.'
    Copied            = 'Copied the import string ({0} banners) to the clipboard.'
    PasteHint         = 'Go back to the Gacha Tracker page, paste (Ctrl+V) into the import box and click Import.'
    CopyFailed        = 'Could not copy automatically. Select the whole string below, copy it (Ctrl+C) and paste it into the import box on the Gacha Tracker page.'
    KeepPrivate       = 'This string contains keys that read your gacha history: do not share it. The keys only work for a limited time.'
    MissingBanners    = 'The game has 5 banners, only {0} were fetched. You can still paste this string or re-run the script.'
    PressEnter        = 'Press Enter to close this window'
}

$script:SdkBaseUrl = 'https://login.elementagames.com/v3/'
$script:SdkServerPub = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEkd8yy112w3su3dipez5r14KmsZ1U7Yz4lWB6KOwQgbSg5i2/c6c1qwPaVvNngZq5TNw6itYAlIn7U5MrLcT5GQ=='
$script:GachaSecret = 'x8flJNZFMnUbEoJtueR2cyr0ytNEfs7h'
$script:ListPath = '/server/index.php/gacha/get_list'

$script:PoolOrder = @('2001', '1001', '3001', '1002', '4001')
$script:PoolNames = @{
    '2001' = 'Limited-Time Repertoire'
    '1001' = 'Standard Repertoire'
    '3001' = 'Limited-Time Monologue'
    '1002' = 'Standard Monologue'
    '4001' = 'Debut Performance'
}
$script:Worlds = @{
    '976' = @{ Region = 'asia'; Name = 'Asia';     TimeOffset = '28800' }
    '977' = @{ Region = 'hmt';  Name = 'HK,MO,TW'; TimeOffset = '28800' }
    '978' = @{ Region = 'eu';   Name = 'Europe';   TimeOffset = '3600'  }
    '979' = @{ Region = 'na';   Name = 'Americas'; TimeOffset = '-18000' }
}

$cryptoSource = @'
using System;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

public static class SpHeCryptoV2
{
    private static readonly byte[] SpkiP256Prefix = new byte[] {
        0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01,
        0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04
    };

    [StructLayout(LayoutKind.Sequential)]
    private struct BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO
    {
        public int cbSize;
        public int dwInfoVersion;
        public IntPtr pbNonce;
        public int cbNonce;
        public IntPtr pbAuthData;
        public int cbAuthData;
        public IntPtr pbTag;
        public int cbTag;
        public IntPtr pbMacContext;
        public int cbMacContext;
        public int cbAAD;
        public long cbData;
        public int dwFlags;
    }

    [DllImport("bcrypt.dll", CharSet = CharSet.Unicode)]
    private static extern int BCryptOpenAlgorithmProvider(out IntPtr phAlgorithm, string pszAlgId, string pszImplementation, uint dwFlags);

    [DllImport("bcrypt.dll")]
    private static extern int BCryptCloseAlgorithmProvider(IntPtr hAlgorithm, uint dwFlags);

    [DllImport("bcrypt.dll", CharSet = CharSet.Unicode)]
    private static extern int BCryptSetProperty(IntPtr hObject, string pszProperty, byte[] pbInput, int cbInput, uint dwFlags);

    [DllImport("bcrypt.dll")]
    private static extern int BCryptGenerateSymmetricKey(IntPtr hAlgorithm, out IntPtr phKey, IntPtr pbKeyObject, int cbKeyObject, byte[] pbSecret, int cbSecret, uint dwFlags);

    [DllImport("bcrypt.dll")]
    private static extern int BCryptDestroyKey(IntPtr hKey);

    [DllImport("bcrypt.dll")]
    private static extern int BCryptEncrypt(IntPtr hKey, byte[] pbInput, int cbInput, ref BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO pPaddingInfo, byte[] pbIV, int cbIV, byte[] pbOutput, int cbOutput, out int pcbResult, uint dwFlags);

    [DllImport("bcrypt.dll")]
    private static extern int BCryptDecrypt(IntPtr hKey, byte[] pbInput, int cbInput, ref BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO pPaddingInfo, byte[] pbIV, int cbIV, byte[] pbOutput, int cbOutput, out int pcbResult, uint dwFlags);

    public static void CreateEcdhSession(string serverSpkiB64, out string clientSpkiB64, out byte[] sharedKey)
    {
        byte[] spki = Convert.FromBase64String(serverSpkiB64);
        if (spki.Length != 91) throw new ArgumentException("Unexpected SPKI length: " + spki.Length);

        byte[] serverBlob = new byte[72];
        serverBlob[0] = 0x45; serverBlob[1] = 0x43; serverBlob[2] = 0x4B; serverBlob[3] = 0x31;
        serverBlob[4] = 0x20; serverBlob[5] = 0x00; serverBlob[6] = 0x00; serverBlob[7] = 0x00;
        Buffer.BlockCopy(spki, 27, serverBlob, 8, 64);

        using (CngKey serverKey = CngKey.Import(serverBlob, CngKeyBlobFormat.EccPublicBlob))
        using (ECDiffieHellmanCng ecdh = new ECDiffieHellmanCng(256))
        {
            ecdh.KeyDerivationFunction = ECDiffieHellmanKeyDerivationFunction.Hash;
            ecdh.HashAlgorithm = CngAlgorithm.Sha256;
            sharedKey = ecdh.DeriveKeyMaterial(serverKey);

            byte[] clientBlob = ecdh.PublicKey.ToByteArray();
            if (clientBlob.Length != 72) throw new InvalidOperationException("Unexpected client ECC blob length: " + clientBlob.Length);
            byte[] clientSpki = new byte[91];
            Buffer.BlockCopy(SpkiP256Prefix, 0, clientSpki, 0, 27);
            Buffer.BlockCopy(clientBlob, 8, clientSpki, 27, 64);
            clientSpkiB64 = Convert.ToBase64String(clientSpki);
        }
    }

    public static byte[] AesGcmEncrypt(byte[] key, byte[] nonce, byte[] plaintext)
    {
        IntPtr hAlg = IntPtr.Zero;
        IntPtr hKey = IntPtr.Zero;
        GCHandle hNonce = GCHandle.Alloc(nonce, GCHandleType.Pinned);
        byte[] tag = new byte[16];
        GCHandle hTag = GCHandle.Alloc(tag, GCHandleType.Pinned);
        try
        {
            int st = BCryptOpenAlgorithmProvider(out hAlg, "AES", null, 0);
            if (st != 0) throw new CryptographicException("BCryptOpenAlgorithmProvider failed: 0x" + st.ToString("X8"));
            byte[] mode = Encoding.Unicode.GetBytes("ChainingModeGCM\0");
            st = BCryptSetProperty(hAlg, "ChainingMode", mode, mode.Length, 0);
            if (st != 0) throw new CryptographicException("BCryptSetProperty failed: 0x" + st.ToString("X8"));
            st = BCryptGenerateSymmetricKey(hAlg, out hKey, IntPtr.Zero, 0, key, key.Length, 0);
            if (st != 0) throw new CryptographicException("BCryptGenerateSymmetricKey failed: 0x" + st.ToString("X8"));

            var info = new BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO();
            info.cbSize = Marshal.SizeOf(typeof(BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO));
            info.dwInfoVersion = 1;
            info.pbNonce = hNonce.AddrOfPinnedObject();
            info.cbNonce = nonce.Length;
            info.pbTag = hTag.AddrOfPinnedObject();
            info.cbTag = tag.Length;

            byte[] ct = new byte[plaintext.Length];
            int cbResult = 0;
            st = BCryptEncrypt(hKey, plaintext, plaintext.Length, ref info, null, 0, ct, ct.Length, out cbResult, 0);
            if (st != 0) throw new CryptographicException("BCryptEncrypt failed: 0x" + st.ToString("X8"));

            byte[] result = new byte[nonce.Length + cbResult + tag.Length];
            Buffer.BlockCopy(nonce, 0, result, 0, nonce.Length);
            Buffer.BlockCopy(ct, 0, result, nonce.Length, cbResult);
            Buffer.BlockCopy(tag, 0, result, nonce.Length + cbResult, tag.Length);
            return result;
        }
        finally
        {
            if (hTag.IsAllocated) hTag.Free();
            if (hNonce.IsAllocated) hNonce.Free();
            if (hKey != IntPtr.Zero) BCryptDestroyKey(hKey);
            if (hAlg != IntPtr.Zero) BCryptCloseAlgorithmProvider(hAlg, 0);
        }
    }

    public static byte[] AesGcmDecrypt(byte[] key, byte[] nonceAndCtAndTag)
    {
        if (nonceAndCtAndTag.Length < 28) throw new CryptographicException("Ciphertext too short");
        byte[] nonce = new byte[12];
        int ctLen = nonceAndCtAndTag.Length - 28;
        byte[] ct = new byte[ctLen];
        byte[] tag = new byte[16];
        Buffer.BlockCopy(nonceAndCtAndTag, 0, nonce, 0, 12);
        Buffer.BlockCopy(nonceAndCtAndTag, 12, ct, 0, ctLen);
        Buffer.BlockCopy(nonceAndCtAndTag, 12 + ctLen, tag, 0, 16);

        IntPtr hAlg = IntPtr.Zero;
        IntPtr hKey = IntPtr.Zero;
        GCHandle hNonce = GCHandle.Alloc(nonce, GCHandleType.Pinned);
        GCHandle hTag = GCHandle.Alloc(tag, GCHandleType.Pinned);
        try
        {
            int st = BCryptOpenAlgorithmProvider(out hAlg, "AES", null, 0);
            if (st != 0) throw new CryptographicException("BCryptOpenAlgorithmProvider failed: 0x" + st.ToString("X8"));
            byte[] mode = Encoding.Unicode.GetBytes("ChainingModeGCM\0");
            st = BCryptSetProperty(hAlg, "ChainingMode", mode, mode.Length, 0);
            if (st != 0) throw new CryptographicException("BCryptSetProperty failed: 0x" + st.ToString("X8"));
            st = BCryptGenerateSymmetricKey(hAlg, out hKey, IntPtr.Zero, 0, key, key.Length, 0);
            if (st != 0) throw new CryptographicException("BCryptGenerateSymmetricKey failed: 0x" + st.ToString("X8"));

            var info = new BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO();
            info.cbSize = Marshal.SizeOf(typeof(BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO));
            info.dwInfoVersion = 1;
            info.pbNonce = hNonce.AddrOfPinnedObject();
            info.cbNonce = nonce.Length;
            info.pbTag = hTag.AddrOfPinnedObject();
            info.cbTag = tag.Length;

            byte[] pt = new byte[ctLen];
            int cbResult = 0;
            st = BCryptDecrypt(hKey, ct, ctLen, ref info, null, 0, pt, pt.Length, out cbResult, 0);
            if (st != 0) throw new CryptographicException("BCryptDecrypt failed: 0x" + st.ToString("X8"));
            if (cbResult == pt.Length) return pt;
            byte[] trimmed = new byte[cbResult];
            Buffer.BlockCopy(pt, 0, trimmed, 0, cbResult);
            return trimmed;
        }
        finally
        {
            if (hTag.IsAllocated) hTag.Free();
            if (hNonce.IsAllocated) hNonce.Free();
            if (hKey != IntPtr.Zero) BCryptDestroyKey(hKey);
            if (hAlg != IntPtr.Zero) BCryptCloseAlgorithmProvider(hAlg, 0);
        }
    }

    public static uint Crc32(byte[] data, int offset, int count)
    {
        uint crc = 0xFFFFFFFFu;
        int end = offset + count;
        for (int i = offset; i < end; i++)
        {
            crc ^= data[i];
            for (int j = 0; j < 8; j++)
            {
                crc = (crc & 1u) != 0 ? (crc >> 1) ^ 0xEDB88320u : (crc >> 1);
            }
        }
        return ~crc;
    }
}
'@

function Say {
    param([string]$Message, [string]$Color = 'Gray')
    Write-Host $Message -ForegroundColor $Color
}

function Step-Title {
    param([string]$Title)
    Write-Host ''
    Say $Title 'Cyan'
}

function Read-FileShared {
    param([string]$Path)
    $fs = New-Object System.IO.FileStream($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
        $ms = New-Object System.IO.MemoryStream
        try {
            $fs.CopyTo($ms)
            return ,$ms.ToArray()
        } finally { $ms.Dispose() }
    } finally { $fs.Dispose() }
}

function Read-Varint {
    param([byte[]]$Bytes, [ref]$Pos)
    [long]$res = 0
    [int]$shift = 0
    while ($Pos.Value -lt $Bytes.Length) {
        [byte]$b = $Bytes[$Pos.Value]
        $Pos.Value++
        $res = $res -bor ([long]($b -band 0x7F) -shl $shift)
        $shift += 7
        if ($b -lt 0x80) { return $res }
    }
    return $res
}

function Read-HeKv {
    param([string]$DataDir)
    $kvBytes = Read-FileShared (Join-Path $DataDir 'HeSDK')
    $crcBytes = Read-FileShared (Join-Path $DataDir 'HeSDK.crc')
    if ($crcBytes.Length -lt 36 -or $kvBytes.Length -lt 8) { return @{} }
    $ver = [BitConverter]::ToUInt32($crcBytes, 4)
    [uint32]$size = 0
    if ($ver -ge 4) {
        $digest0 = [BitConverter]::ToUInt32($crcBytes, 0)
        $sz28 = [BitConverter]::ToUInt32($crcBytes, 28)
        $sz32 = [BitConverter]::ToUInt32($crcBytes, 32)
        if ($sz28 -gt 0 -and (4 + [int64]$sz28) -le $kvBytes.Length) {
            if (('SpHeCryptoV2' -as [type]) -and ([SpHeCryptoV2]::Crc32($kvBytes, 4, [int]$sz28) -eq $digest0)) {
                $size = $sz28
            } elseif ($sz32 -gt 0 -and $crcBytes.Length -ge 40 -and (4 + [int64]$sz32) -le $kvBytes.Length -and
                      ('SpHeCryptoV2' -as [type]) -and ([SpHeCryptoV2]::Crc32($kvBytes, 4, [int]$sz32) -eq [BitConverter]::ToUInt32($crcBytes, 36))) {
                $size = $sz32
            } else {
                $size = $sz28
            }
        } elseif ($sz32 -gt 0 -and (4 + [int64]$sz32) -le $kvBytes.Length) {
            $size = $sz32
        }
    } else {
        $size = [BitConverter]::ToUInt32($kvBytes, 0)
    }
    if ($size -eq 0) { $size = [uint32]([Math]::Max(0, $kvBytes.Length - 4)) }
    $end = [Math]::Min($kvBytes.Length, 4 + [int]$size)
    $pos = 4
    $null = Read-Varint -Bytes $kvBytes -Pos ([ref]$pos)
    $items = @{}
    while ($pos -lt $end) {
        $kl = [int](Read-Varint -Bytes $kvBytes -Pos ([ref]$pos))
        if ($kl -le 0 -or $kl -gt 300 -or ($pos + $kl) -gt $end) { break }
        $k = [System.Text.Encoding]::UTF8.GetString($kvBytes, $pos, $kl)
        $pos += $kl
        $vl = [int](Read-Varint -Bytes $kvBytes -Pos ([ref]$pos))
        if ($vl -lt 0 -or ($pos + $vl) -gt $end) { break }
        $v = New-Object byte[] $vl
        if ($vl -gt 0) { [Buffer]::BlockCopy($kvBytes, $pos, $v, 0, $vl) }
        $pos += $vl
        $items[$k] = $v
    }
    return $items
}

function Read-KvString {
    param([byte[]]$Val)
    if ($null -eq $Val -or $Val.Length -eq 0) { return '' }
    $pos = 0
    $n = [int](Read-Varint -Bytes $Val -Pos ([ref]$pos))
    if ($n -le 0 -or ($pos + $n) -gt $Val.Length) { return '' }
    return [System.Text.Encoding]::UTF8.GetString($Val, $pos, $n)
}

function Decrypt-HeOneKey {
    param([string]$DataDir, [byte[]]$Val)
    $mkEnc = Read-FileShared (Join-Path $DataDir '.kv_mk.bin')
    $mk = [System.Security.Cryptography.ProtectedData]::Unprotect($mkEnc, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { $hashBytes = $sha.ComputeHash($mk) } finally { $sha.Dispose() }
    $hex = -join ($hashBytes | ForEach-Object { $_.ToString('x2') })
    $aesKey = [System.Text.Encoding]::ASCII.GetBytes($hex.Substring(0, 24))
    $aesIv  = [System.Text.Encoding]::ASCII.GetBytes($hex.Substring(24, 16))
    $b64 = Read-KvString $Val
    $raw = [Convert]::FromBase64String($b64)
    $aes = [System.Security.Cryptography.Aes]::Create()
    try {
        $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
        $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
        $aes.Key = $aesKey
        $aes.IV = $aesIv
        $dec = $aes.CreateDecryptor()
        try {
            $pt = $dec.TransformFinalBlock($raw, 0, $raw.Length)
            return ([System.Text.Encoding]::UTF8.GetString($pt) | ConvertFrom-Json)
        } finally { $dec.Dispose() }
    } finally { $aes.Dispose() }
}

function Get-DeviceUdid {
    $regPaths = @(
        'HKLM:\Software\Happyelements\SilverPalaceLauncherGlobal',
        'HKCU:\Software\Happyelements\SilverPalaceLauncherGlobal',
        'HKLM:\Software\WOW6432Node\Happyelements\SilverPalaceLauncherGlobal'
    )
    foreach ($rp in $regPaths) {
        try {
            $val = (Get-ItemProperty -Path $rp -Name 'DeviceUDID' -ErrorAction Stop).DeviceUDID
            if (-not [string]::IsNullOrWhiteSpace($val)) { return [string]$val }
        } catch { }
    }
    return ''
}

function Parse-LauncherBindingPaths {
    param([string]$Raw)
    $paths = New-Object System.Collections.Generic.List[string]
    if ([string]::IsNullOrWhiteSpace($Raw)) { return @() }
    $m = [regex]::Match($Raw, '(?s)^\s*(\[.*\]|\{.*\})\s*(\r?\n|$)')
    $json = if ($m.Success) { $m.Groups[1].Value } else { ($Raw -split "`r?`n")[0] }
    try {
        $arr = $json | ConvertFrom-Json
        foreach ($entry in @($arr)) {
            foreach ($prop in @('SilverPalacerPath', 'SilverPalacePath', 'InstallPath', 'GamePath')) {
                if ($entry.PSObject.Properties.Name -contains $prop) {
                    $gp = [string]$entry.$prop
                    if (-not [string]::IsNullOrWhiteSpace($gp) -and -not $paths.Contains($gp)) { $paths.Add($gp) }
                }
            }
        }
    } catch {
        Write-Warning "Failed to parse launcher binding JSON: $($_.Exception.Message)"
        foreach ($rm in [regex]::Matches($Raw, '"(?:SilverPalacer?Path|InstallPath|GamePath)"\s*:\s*"((?:\\.|[^"\\])+)"')) {
            $gp = $rm.Groups[1].Value.Replace('\\', '\')
            if (-not [string]::IsNullOrWhiteSpace($gp) -and -not $paths.Contains($gp)) { $paths.Add($gp) }
        }
    }
    return $paths.ToArray()
}

function Find-HeDataDir {
    param([string]$ExplicitDir)
    $candidates = New-Object System.Collections.Generic.List[string]
    $addCand = {
        param([string]$p)
        if ([string]::IsNullOrWhiteSpace($p)) { return }
        $norm = $p.Replace('/', '\').TrimEnd('\')
        if (-not $candidates.Contains($norm)) { $candidates.Add($norm) }
    }

    if (-not [string]::IsNullOrWhiteSpace($ExplicitDir)) {
        & $addCand $ExplicitDir
        & $addCand (Join-Path $ExplicitDir 'Saved\HeSDKGlobal\Data')
        & $addCand (Join-Path $ExplicitDir 'SilverPalace\Saved\HeSDKGlobal\Data')
        & $addCand (Join-Path $ExplicitDir 'Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data')
    }

    foreach ($launcherDir in @('SilverPalaceLauncherGlobal', 'SilverPalaceLauncherGoogle')) {
        $bindFile = Join-Path $env:APPDATA "$launcherDir\game_install_binding.conf.dat"
        if (Test-Path -LiteralPath $bindFile) {
            try {
                $raw = Get-Content -LiteralPath $bindFile -Raw -ErrorAction Stop
                foreach ($gp in @(Parse-LauncherBindingPaths $raw)) {
                    & $addCand (Join-Path $gp 'SilverPalace\Saved\HeSDKGlobal\Data')
                }
            } catch {
                Write-Warning "Failed to read ${bindFile}: $($_.Exception.Message)"
            }
        }
    }

    foreach ($uninstPath in @(
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )) {
        try {
            foreach ($item in @(Get-ItemProperty -Path $uninstPath -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Silver\s*Palace' })) {
                $loc = [string]$item.InstallLocation
                if (-not [string]::IsNullOrWhiteSpace($loc)) {
                    & $addCand (Join-Path $loc 'Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data')
                    & $addCand (Join-Path $loc 'SilverPalace\Saved\HeSDKGlobal\Data')
                }
            }
        } catch { }
    }

    try {
        foreach ($proc in @(Get-Process -Name 'SilverPalaceClient-Win64-Shipping' -ErrorAction SilentlyContinue)) {
            if ($proc.Path) {
                $binDir = Split-Path -Parent $proc.Path
                $spDir = Split-Path -Parent (Split-Path -Parent $binDir)
                & $addCand (Join-Path $spDir 'Saved\HeSDKGlobal\Data')
            }
        }
    } catch { }

    foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
        if ($drive.DriveType -ne [System.IO.DriveType]::Fixed -or -not $drive.IsReady) { continue }
        $root = $drive.Name
        foreach ($rel in @(
            'SilverPalaceGamesGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data',
            'Program Files\SilverPalaceGamesGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data',
            'Program Files (x86)\SilverPalaceGamesGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data',
            'SilverPalaceLauncherGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data',
            'Program Files\SilverPalaceLauncherGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data',
            'Program Files (x86)\SilverPalaceLauncherGlobal\Silver Palace\SilverPalace\Saved\HeSDKGlobal\Data'
        )) {
            & $addCand (Join-Path $root $rel)
        }
    }

    if ($env:LOCALAPPDATA) {
        & $addCand (Join-Path $env:LOCALAPPDATA 'SilverPalace\Saved\HeSDKGlobal\Data')
    }

    $fallback = $null
    foreach ($dir in $candidates) {
        $fKv = Join-Path $dir 'HeSDK'
        $fCrc = Join-Path $dir 'HeSDK.crc'
        $fMk = Join-Path $dir '.kv_mk.bin'
        if (-not ((Test-Path -LiteralPath $fKv) -and (Test-Path -LiteralPath $fCrc) -and (Test-Path -LiteralPath $fMk))) {
            continue
        }
        try {
            $it = Read-HeKv $dir
            if (-not $it.ContainsKey('HeSDKAccount.HeSDKUserInfo_onekey')) { continue }
            $onekeyVal = Read-KvString $it['HeSDKAccount.HeSDKUserInfo_onekey']
            if ([string]::IsNullOrWhiteSpace($onekeyVal)) { continue }
            $ver = if ($it.ContainsKey('HeSDKMetaInfo.LastVersion')) { Read-KvString $it['HeSDKMetaInfo.LastVersion'] } else { '' }
            if ($ver -notmatch '^0\.') {
                return @{ Dir = $dir; Items = $it; Tried = $candidates.ToArray() }
            }
            if ($null -eq $fallback) { $fallback = @{ Dir = $dir; Items = $it; Tried = $candidates.ToArray() } }
        } catch {
            Write-Warning "Failed to read KV at ${dir}: $($_.Exception.Message)"
        }
    }
    if ($null -ne $fallback) { return $fallback }
    return @{ Dir = ''; Items = $null; Tried = $candidates.ToArray() }
}

function Invoke-HeSdkCall {
    param([string]$Path, [hashtable]$BodyObj, [object]$User, [string]$Udid, [string]$GameVersion)
    $clientPub = ''
    [byte[]]$sharedKey = $null
    [SpHeCryptoV2]::CreateEcdhSession($script:SdkServerPub, [ref]$clientPub, [ref]$sharedKey)

    $channelName = if ($User.ChannelName) { [string]$User.ChannelName } else { 'email' }
    $bodyJson = ($BodyObj | ConvertTo-Json -Compress)

    $nonce = New-Object byte[] 12
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($nonce) } finally { $rng.Dispose() }
    $cipherBytes = [SpHeCryptoV2]::AesGcmEncrypt($sharedKey, $nonce, [System.Text.Encoding]::UTF8.GetBytes($bodyJson))
    $cipherB64 = [Convert]::ToBase64String($cipherBytes)

    $headers = @{
        'Lys-Service'               = 'app'
        'Lys-Client-Pub'            = $clientPub
        'lys-request-base64encoded' = 'true'
        'sdk-udid'                  = $Udid
        'sdk-appid'                 = 'silver'
        'sdk-channelname'           = $channelName
        'sdk-gameversion'           = $(if ($GameVersion) { $GameVersion } else { '1.0.1.0' })
        'sdk-platform'              = 'windows'
        'Lys-TraceId'               = ([Guid]::NewGuid().ToString('N'))
        'Lys-DcAppId'               = 'silver_pcen_prod'
        'Lys-SessionId'             = ([Guid]::NewGuid().ToString('N').ToUpper())
        'Lys-PageSource'            = 'login'
    }

    $resp = Invoke-RestMethod -Uri ($script:SdkBaseUrl + $Path) -Method Post -ContentType 'application/json' -Headers $headers -Body $cipherB64 -TimeoutSec 20
    if ($null -eq $resp) { return @{ Ok = $false; Code = -1; Message = 'Empty response' } }
    if ($resp.code -ne 0) { return @{ Ok = $false; Code = $resp.code; Message = [string]$resp.message } }

    $decBytes = [SpHeCryptoV2]::AesGcmDecrypt($sharedKey, [Convert]::FromBase64String([string]$resp.data))
    $data = ([System.Text.Encoding]::UTF8.GetString($decBytes) | ConvertFrom-Json)
    return @{ Ok = $true; Data = $data }
}

function Invoke-HeAuthorize {
    param([object]$User, [string]$Udid, [string]$GameVersion)
    $channelName = if ($User.ChannelName) { [string]$User.ChannelName } else { 'email' }
    $bodyObj = @{
        channelToken = [string]$User.ChannelToken
        heiToken     = [string]$User.HeiToken
        udid         = $Udid
        channelName  = $channelName
    }
    $res = Invoke-HeSdkCall -Path 'api/v3/passport/authorize' -BodyObj $bodyObj -User $User -Udid $Udid -GameVersion $GameVersion
    if (-not $res.Ok) { return $res }
    if (-not $res.Data -or [string]::IsNullOrWhiteSpace([string]$res.Data.ticket)) {
        return @{ Ok = $false; Code = -2; Message = 'Missing ticket' }
    }
    return @{ Ok = $true; Ticket = [string]$res.Data.ticket }
}

function Invoke-HeRoleQuery {
    param([object]$User, [string]$Udid, [string]$GameVersion)
    $bodyObj = @{
        channelToken   = [string]$User.ChannelToken
        heiToken       = [string]$User.HeiToken
        roleQueryScope = 'AUTO_ASSOCIATED'
    }
    $res = Invoke-HeSdkCall -Path 'api/v3/passport/role/query' -BodyObj $bodyObj -User $User -Udid $Udid -GameVersion $GameVersion
    if (-not $res.Ok) { return $res }
    $roles = if ($res.Data -and $null -ne $res.Data.list) { @($res.Data.list) } else { @() }
    $silverRoles = @($roles | Where-Object { $_.appId -eq 'silver' -and -not [string]::IsNullOrWhiteSpace([string]$_.roleUid) } | Sort-Object -Property updatedAt -Descending)
    if ($silverRoles.Count -eq 0) { return @{ Ok = $false; Code = -3; Message = 'No character role found' } }
    $out = New-Object System.Collections.Generic.List[object]
    $seen = @{}
    foreach ($r in $silverRoles) {
        $sid = [string]$r.serverId
        $rid = [string]$r.roleUid
        $key = "${sid}:${rid}"
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        $out.Add([PSCustomObject]@{
            RoleId     = $rid
            ServerId   = $sid
            ServerName = [string]$r.serverName
            RoleName   = [string]$r.roleName
            UserId     = [string]$r.sdkUid
            UpdatedAt  = [int64]$r.updatedAt
        })
    }
    return @{ Ok = $true; Roles = $out.ToArray() }
}

function Get-PoolToken {
    param(
        [string]$GachaHost,
        [string]$Region,
        [string]$TimeOffset,
        [string]$PoolId,
        [string]$RoleId,
        [string]$WorldId,
        [string]$UserId,
        [string]$Udid,
        [string]$Ticket
    )
    $ts = [int64]([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
    $p = [ordered]@{
        inapp      = '1'
        lang       = 'c_en'
        packtype   = 'release'
        pool_id    = $PoolId
        region     = $Region
        role_id    = $RoleId
        ticket     = $Ticket
        timeoffset = $TimeOffset
        timestamp  = "$ts"
        udid       = $Udid
        user_id    = $UserId
        world_id   = $WorldId
    }
    $parts = @()
    foreach ($k in $p.Keys) {
        $parts += "$k=$([Uri]::EscapeDataString([string]$p[$k]))"
    }
    $formatted = $parts -join '&'
    $md5 = [System.Security.Cryptography.MD5]::Create()
    try { $signBytes = $md5.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($formatted + $script:GachaSecret)) } finally { $md5.Dispose() }
    $sign = -join ($signBytes | ForEach-Object { $_.ToString('x2') })

    $url = "https://$GachaHost/gacha/redirect?$formatted&sign=$sign"
    $resp = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 20
    $m = [regex]::Match([string]$resp.Content, 'GACHA_ACCESS_TOKEN\s*=\s*"([^"]+)"')
    if (-not $m.Success) { return '' }
    return $m.Groups[1].Value
}

function Verify-Token {
    param([string]$GachaHost, [string]$Token)
    $ms = [int64]([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    $url = "https://$GachaHost$($script:ListPath)?page=1&cursor=&t=$ms"
    try {
        $resp = Invoke-RestMethod -Uri $url -Headers @{ Authorization = "Bearer $Token" } -TimeoutSec 15
        if ($resp.code -ne 0) { return @{ Ok = $false } }
        $list = @($resp.data.log_data | Where-Object { $null -ne $_ })
        $name = if ($list.Count -gt 0 -and $list[0].pool_type_name) { [string]$list[0].pool_type_name } else { '' }
        return @{
            Ok    = $true
            Count = $list.Count
            Pages = [int]$resp.data.total_page
            Name  = $name
        }
    } catch {
        return @{ Ok = $false }
    }
}

function Copy-TextToClipboard {
    param([string]$Value)
    try {
        Set-Clipboard -Value $Value -ErrorAction Stop
        return $true
    } catch { }
    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = 'clip.exe'
        $psi.RedirectStandardInput = $true
        $psi.UseShellExecute = $false
        $proc = [System.Diagnostics.Process]::Start($psi)
        $proc.StandardInput.Write($Value)
        $proc.StandardInput.Close()
        $proc.WaitForExit(3000) | Out-Null
        return ($proc.ExitCode -eq 0)
    } catch {
        return $false
    }
}

function Invoke-SpTracker {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
    Add-Type -AssemblyName System.Security
    if (-not ('SpHeCryptoV2' -as [type])) {
        Add-Type -TypeDefinition $cryptoSource -Language CSharp
    }

    Say $script:Text.Title 'Cyan'

    Step-Title $script:Text.StepRead
    $found = Find-HeDataDir $GameDir
    if ($null -eq $found -or [string]::IsNullOrWhiteSpace([string]$found.Dir)) {
        Say $script:Text.DataNotFound 'Red'
        Say $script:Text.DataNotFoundHint 'Yellow'
        if ($found -and $found.Tried) {
            foreach ($cand in @($found.Tried)) {
                Say ("  - $cand") 'DarkGray'
            }
        }
        return
    }

    $udid = Get-DeviceUdid
    if ([string]::IsNullOrWhiteSpace($udid)) {
        Say $script:Text.UdidNotFound 'Red'
        return
    }

    try {
        $items = $found.Items
        $user = Decrypt-HeOneKey $found.Dir $items['HeSDKAccount.HeSDKUserInfo_onekey']
        $kvRoleId = if ($items.ContainsKey('HeSDKUserInfo.HeSDKGameRoleId')) { Read-KvString $items['HeSDKUserInfo.HeSDKGameRoleId'] } else { '' }
        $kvWorldId = if ($items.ContainsKey('HeSDKUserInfo.HeSDKGameServerId')) { Read-KvString $items['HeSDKUserInfo.HeSDKGameServerId'] } else { '' }
        $kvUserId = if ($items.ContainsKey('HeSDKUserInfo.HeSDKGameUserId')) { Read-KvString $items['HeSDKUserInfo.HeSDKGameUserId'] } else { '' }
        $gameVer = if ($items.ContainsKey('HeSDKMetaInfo.LastVersion')) { Read-KvString $items['HeSDKMetaInfo.LastVersion'] } else { '1.0.1.0' }
    } catch {
        Say ($script:Text.SessionError -f $_.Exception.Message) 'Red'
        return
    }

    if (-not $user -or [string]::IsNullOrWhiteSpace([string]$user.ChannelToken) -or [string]::IsNullOrWhiteSpace([string]$user.HeiToken)) {
        Say ($script:Text.SessionError -f 'Missing ChannelToken/HeiToken') 'Red'
        return
    }

    $roleId = $kvRoleId
    $worldId = $kvWorldId
    $userId = if (-not [string]::IsNullOrWhiteSpace($kvUserId)) { $kvUserId } else { [string]$user.SdkUid }

    $roleRes = Invoke-HeRoleQuery -User $user -Udid $udid -GameVersion $gameVer
    if ($roleRes.Ok -and $roleRes.Roles.Count -gt 0) {
        $roles = @($roleRes.Roles)
        $picked = $null
        if (-not [string]::IsNullOrWhiteSpace($ServerId)) {
            $picked = $roles | Where-Object { $_.ServerId -eq $ServerId } | Select-Object -First 1
        }
        if ($null -eq $picked -and $roles.Count -eq 1) {
            $picked = $roles[0]
        } elseif ($null -eq $picked -and $roles.Count -gt 1) {
            $ordered = New-Object System.Collections.Generic.List[object]
            if (-not [string]::IsNullOrWhiteSpace($kvWorldId)) {
                foreach ($r in $roles) { if ($r.ServerId -eq $kvWorldId) { $ordered.Add($r) } }
            }
            foreach ($r in $roles) {
                if (-not ($ordered | Where-Object { $_.ServerId -eq $r.ServerId -and $_.RoleId -eq $r.RoleId })) {
                    $ordered.Add($r)
                }
            }
            Write-Host ''
            for ($i = 0; $i -lt $ordered.Count; $i++) {
                $r = $ordered[$i]
                $wInfo = $script:Worlds[$r.ServerId]
                $sName = if ($wInfo) { $wInfo.Name } elseif ($r.ServerName) { $r.ServerName } else { $r.ServerId }
                $rLabel = if ($r.RoleName) { " - $($r.RoleName)" } else { '' }
                Say ("  [$($i + 1)] $sName ($($r.ServerId)) - UID $($r.RoleId)$rLabel") 'White'
            }
            $selIdx = 0
            if ($Host.Name -eq 'ConsoleHost') {
                $ans = Read-Host "Select server [1-$($ordered.Count)] (Enter = 1)"
                [int]$parsed = 0
                if ([int]::TryParse($ans, [ref]$parsed) -and $parsed -ge 1 -and $parsed -le $ordered.Count) {
                    $selIdx = $parsed - 1
                }
            }
            $picked = $ordered[$selIdx]
        }
        if ($null -ne $picked) {
            $roleId = $picked.RoleId
            $worldId = $picked.ServerId
            if (-not [string]::IsNullOrWhiteSpace($picked.UserId)) { $userId = $picked.UserId }
        }
    } elseif ([string]::IsNullOrWhiteSpace($worldId) -and $user.ServerId) {
        $worldId = [string]$user.ServerId
    }

    if ([string]::IsNullOrWhiteSpace($roleId) -or [string]::IsNullOrWhiteSpace($worldId) -or [string]::IsNullOrWhiteSpace($userId)) {
        Say ($script:Text.SessionError -f 'Incomplete session fields') 'Red'
        return
    }

    $world = $script:Worlds[$worldId]
    $serverLabel = if ($world) { "$($world.Name) ($worldId)" } else { $worldId }
    Say ($script:Text.Account -f $roleId, $serverLabel) 'White'

    if (-not $world) {
        Say ($script:Text.RegionUnsupported -f $worldId) 'Red'
        return
    }

    $gachaHost = "pd-release-$($world.Region)-gacha.silverpalacegame.com"

    Step-Title $script:Text.StepFetch
    $captured = [ordered]@{}
    foreach ($poolId in $script:PoolOrder) {
        $bannerName = $script:PoolNames[$poolId]
        $auth = Invoke-HeAuthorize -User $user -Udid $udid -GameVersion $gameVer
        if (-not $auth.Ok) {
            if ($auth.Code -eq 1028 -or $auth.Code -eq 401 -or $auth.Code -eq 1001) {
                Say ($script:Text.AuthExpired -f $auth.Code, $auth.Message) 'Red'
                return
            }
            Say ($script:Text.PoolFail -f $bannerName, "$($auth.Code) $($auth.Message)") 'Yellow'
            continue
        }

        $tok = Get-PoolToken -GachaHost $gachaHost -Region $world.Region -TimeOffset $world.TimeOffset `
            -PoolId $poolId -RoleId $roleId -WorldId $worldId -UserId $userId -Udid $udid -Ticket $auth.Ticket
        if ([string]::IsNullOrWhiteSpace($tok)) {
            Say ($script:Text.PoolFail -f $bannerName, 'empty token') 'Yellow'
            continue
        }

        if ($NoVerify) {
            $captured[$poolId] = $tok
            Say ($script:Text.PoolOk -f $bannerName, $roleId, $script:Text.NotVerified) 'Green'
            continue
        }

        $check = Verify-Token -GachaHost $gachaHost -Token $tok
        if (-not $check.Ok) {
            $shortTok = if ($tok.Length -gt 8) { $tok.Substring(0, 8) + '...' } else { $tok }
            Say ($script:Text.TokenBad -f $shortTok) 'Yellow'
            continue
        }

        $captured[$poolId] = $tok
        $info = if ($check.Count -eq 0) {
            $script:Text.NoRecords
        } else {
            $displayName = if ($check.Name) { $check.Name } else { $bannerName }
            $script:Text.Pages -f $displayName, $check.Pages
        }
        Say ($script:Text.PoolOk -f $bannerName, $roleId, $info) 'Green'
    }

    Step-Title $script:Text.StepPaste
    if ($captured.Count -eq 0) {
        Say $script:Text.NoToken 'Red'
        Say $script:Text.RunAgain 'Gray'
        return
    }

    $pairs = @()
    foreach ($pidKey in $captured.Keys) {
        $pairs += "${pidKey}:$($captured[$pidKey])"
    }
    $output = "$roleId|$worldId|" + ($pairs -join '|')

    if (Copy-TextToClipboard $output) {
        Say ($script:Text.Copied -f $captured.Count) 'Green'
        Say $script:Text.PasteHint 'White'
    } else {
        Say $script:Text.CopyFailed 'Yellow'
        Write-Host ''
        Write-Host $output
    }

    Write-Host ''
    Say $script:Text.KeepPrivate 'DarkGray'
    if ($captured.Count -lt 5) {
        Say ($script:Text.MissingBanners -f $captured.Count) 'Yellow'
    }
}

try {
    Invoke-SpTracker
} catch {
    Say ($script:Text.UnexpectedError -f $_.Exception.Message) 'Red'
    Say $script:Text.Support 'Gray'
} finally {
    if ($Host.Name -eq 'ConsoleHost') {
        Write-Host ''
        $null = Read-Host $script:Text.PressEnter
    }
}
