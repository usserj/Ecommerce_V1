/* static/js/mobile-nav.js */
document.addEventListener('DOMContentLoaded', function() {

    function initBottomNav() {
        const bottomNav = document.querySelector('.bottom-nav');
        if (!bottomNav) return;

        const currentPath = window.location.pathname;
        const links = bottomNav.querySelectorAll('.bottom-nav__item');

        links.forEach(link => link.classList.remove('active'));

        let bestMatch = null;
        links.forEach(link => {
            const linkPath = new URL(link.href).pathname;
            if (currentPath === linkPath) {
                bestMatch = link;
            } else if (currentPath.startsWith(linkPath) && linkPath !== '/') {
                if (!bestMatch || linkPath.length > new URL(bestMatch.href).pathname.length) {
                    bestMatch = link;
                }
            }
        });

        if (bestMatch) {
            bestMatch.classList.add('active');
        } else if (currentPath === '/') {
            const homeLink = bottomNav.querySelector('.bottom-nav__item[href="/"]');
            if (homeLink) homeLink.classList.add('active');
        }
    }

    function initAnnouncementBar() {
        const bar = document.querySelector('[data-announcement-bar]');
        const closeBtn = document.querySelector('[data-announcement-close]');

        if (!bar) {
            // Si no hay announcement bar, remover la clase del body
            document.body.classList.remove('has-announcement');
            return;
        }

        // Añadir clase al body cuando announcement bar está visible
        if (localStorage.getItem('announcementDismissed') !== 'true') {
            document.body.classList.add('has-announcement');
        } else {
            bar.classList.add('is-hidden');
            document.body.classList.remove('has-announcement');
        }

        if (!closeBtn) return;

        closeBtn.addEventListener('click', () => {
            bar.classList.add('is-hidden');
            document.body.classList.remove('has-announcement');
            try {
                localStorage.setItem('announcementDismissed', 'true');
            } catch (e) {
                console.error("No se pudo guardar el estado en localStorage.", e);
            }
        });
    }

    initAnnouncementBar();  // Ejecutar PRIMERO para aplicar clase al body
    initBottomNav();
});
