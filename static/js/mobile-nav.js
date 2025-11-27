// A global function to update all cart badges
function updateCartBadges(count) {
    const badges = [
        document.getElementById('cart-badge-mobile'),
        document.getElementById('cart-badge-desktop'),
        document.getElementById('cart-badge-bottom')
    ];
    
    badges.forEach(badge => {
        if (badge) {
            if (count > 0) {
                badge.textContent = count;
                badge.classList.remove('d-none');
            } else {
                badge.classList.add('d-none');
            }
        }
    });
}

document.addEventListener('DOMContentLoaded', function() {

    // --- Announcement Bar Logic ---
    function initAnnouncementBar() {
        const announcementBar = document.getElementById('announcement-bar');
        if (!announcementBar) return;

        const closeBtn = document.getElementById('close-announcement');
        const announcementHiddenTimestamp = localStorage.getItem('announcementHiddenTimestamp');
        const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;

        let shouldShow = true;
        if (announcementHiddenTimestamp) {
            if (Date.now() - parseInt(announcementHiddenTimestamp, 10) < ONE_DAY_IN_MS) {
                shouldShow = false;
            }
        }

        if (shouldShow) {
            announcementBar.style.display = 'flex';
        } else {
            announcementBar.style.display = 'none';
        }

        if(closeBtn) {
            closeBtn.addEventListener('click', function() {
                announcementBar.style.display = 'none';
                localStorage.setItem('announcementHiddenTimestamp', Date.now().toString());
            });
        }
    }

    // --- Bottom Navigation Logic ---
    function initBottomNav() {
        const bottomNav = document.querySelector('.bottom-nav');
        if (!bottomNav) return;

        const currentPath = window.location.pathname;
        const navLinks = bottomNav.querySelectorAll('.bottom-nav__item');

        navLinks.forEach(link => {
            const linkPath = link.getAttribute('href');
            // Special case for home, otherwise check if path starts with the link
            if (linkPath === '/' && currentPath === '/') {
                link.classList.add('active');
            } else if (linkPath !== '/' && currentPath.startsWith(linkPath)) {
                link.classList.add('active');
            }
        });
    }

    // --- Initializations ---
    initAnnouncementBar();
    initBottomNav();

    // Initial cart badge update
    if (window.CHATBOT_CONFIG && typeof window.CHATBOT_CONFIG.cartCount !== 'undefined') {
        updateCartBadges(window.CHATBOT_CONFIG.cartCount);
    }
});