import { loadSavedData, mergeAndSaveImport } from './tracker-storage.js';
import { BANNER_MAP, calculateBannerStats } from './tracker-stats.js';

const importInput = document.getElementById('import-file-input');
const exportBtn = document.getElementById('export-btn');

function renderBanner(bannerKey, entries, stats) {
    const win = document.querySelector(`.banner-window[data-banner="${bannerKey}"]`);
    if (!win) return;

    const list = win.querySelector('.banner-items');
    list.replaceChildren(
        ...entries.map((text) => {
            const li = document.createElement('li');
            li.textContent = text;
            return li;
        })
    );

    win.querySelector('[data-stat="total-pulls"]').textContent = stats.totalPulls;
    win.querySelector('[data-stat="average-pity"]').textContent = stats.averagePity;
    win.querySelector('[data-stat="pity-5"]').textContent = stats.pity5;
    win.querySelector('[data-stat="pity-4"]').textContent = stats.pity4;
}

function renderAllBanners(pulls) {
    const grouped = {};
    for (const pull of pulls) {
        (grouped[pull.pool_type_name] ??= []).push(pull);
    }

    for (const [poolName, bannerKey] of Object.entries(BANNER_MAP)) {
        const { entries, stats } = calculateBannerStats(grouped[poolName] ?? []);
        renderBanner(bannerKey, entries, stats);
    }
}

importInput.addEventListener('change', async () => {
    const file = importInput.files[0];
    if (!file) return;

    try {
        const parsed = JSON.parse(await file.text());
        const updated = mergeAndSaveImport(parsed);
        renderAllBanners(updated.pulls);
    } catch (err) {
        console.error(err);
        alert(`Import failed: ${err.message}`);
    } finally {
        importInput.value = ''; // in case it's the same file
    }
});

exportBtn.addEventListener('click', () => {
    const data = loadSavedData();
    const now = new Date();

    const payload = {
        game: data.game,
        exported_at: now.toISOString(),
        total_pulls: data.pulls.length,
        pulls: data.pulls,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `silver-palace-pulls-${now.toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
});

renderAllBanners(loadSavedData().pulls);