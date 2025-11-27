/* static/js/mobile-nav.js */
document.addEventListener('DOMContentLoaded', function() {
    
    function initBottomNav() {
        const bottomNav = document.querySelector('.bottom-nav');
        if (!bottomNav) return;

        const currentPath = window.location.pathname;
        const links = bottomNav.querySelectorAll('.bottom-nav__link');

        links.forEach(link => link.classList.remove('is-active'));

        let bestMatch = null;
        links.forEach(link => {
            const linkPath = new URL(link.href).pathname;
            if (currentPath === linkPath) {
                bestMatch = link;
            }
        });

        if (bestMatch) {
            bestMatch.classList.add('is-active');
        } else if (currentPath === '/') {
            const homeLink = bottomNav.querySelector('a[href*="/"]');
            if (homeLink) homeLink.classList.add('is-active');
        }
    }

    function initAnnouncementBar() {
        const bar = document.querySelector('[data-announcement-bar]');
        const closeBtn = document.querySelector('[data-announcement-close]');

        if (!bar || !closeBtn) return;

        if (localStorage.getItem('announcementDismissed') === 'true') {
            bar.classList.add('is-hidden');
            return;
        }

        closeBtn.addEventListener('click', () => {
            bar.classList.add('is-hidden');
            try {
                localStorage.setItem('announcementDismissed', 'true');
            } catch (e) {
                console.error("No se pudo guardar el estado en localStorage.", e);
            }
        });
    }

    initBottomNav();
    initAnnouncementBar();
});