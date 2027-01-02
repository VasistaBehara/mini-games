(() => {
    const button = document.getElementById('install-arcade');
    const hint = document.getElementById('install-hint');
    const standalone = window.matchMedia('(display-mode: standalone)');
    let installPrompt;

    if (button) {
        const updateVisibility = () => {
            button.hidden = standalone.matches || navigator.standalone === true;
        };
        updateVisibility();
        standalone.addEventListener('change', updateVisibility);
        window.addEventListener('beforeinstallprompt', event => {
            event.preventDefault();
            installPrompt = event;
        });
        window.addEventListener('appinstalled', () => {
            installPrompt = undefined;
            button.hidden = true;
            hint.textContent = '';
        });
        button.addEventListener('click', async () => {
            if (!installPrompt) {
                const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
                    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
                hint.textContent = appleMobile ?
                    'Open Safari, then tap Share and Add to Home Screen.' :
                    'Open Chrome’s menu and choose Install app or Add to Home screen.';
                return;
            }
            const prompt = installPrompt;
            installPrompt = undefined;
            try {
                await prompt.prompt();
            } catch {
                hint.textContent = 'Use Chrome’s menu to install the arcade.';
            }
        });
    }

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register(new URL('../sw.js', document.currentScript.src))
            .catch(error => console.warn('Offline arcade setup failed.', error));
    }
})();
