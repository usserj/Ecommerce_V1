/**
 * Main JavaScript - Tienda Virtual
 * Handles core UI interactions, AJAX calls, and component initializations.
 */

(function() {
    'use strict';

    // ===========================
    // Utility Functions
    // ===========================

    function getCSRFToken() {
        return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    }

    function showAlert(type, message) {
        const container = document.getElementById('alertsContainer') || createAlertsContainer();
        const alert = document.createElement('div');
        alert.className = `alert alert-${type} alert-dismissible fade show m-0`;
        alert.role = 'alert';
        alert.innerHTML = `${message}<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>`;
        container.appendChild(alert);
        setTimeout(() => new bootstrap.Alert(alert).close(), 5000);
    }

    function createAlertsContainer() {
        const container = document.createElement('div');
        container.id = 'alertsContainer';
        Object.assign(container.style, {
            position: 'fixed', top: '80px', right: '20px', zIndex: '1056', maxWidth: '400px'
        });
        document.body.appendChild(container);
        return container;
    }
    
    function showLoading(show = true) {
        let overlay = document.getElementById('loadingOverlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'loadingOverlay';
            overlay.className = 'spinner-overlay';
            overlay.innerHTML = '<div class="spinner-border text-light" role="status"><span class="visually-hidden">Cargando...</span></div>';
            document.body.appendChild(overlay);
        }
        overlay.style.display = show ? 'flex' : 'none';
    }

    function updateCartBadge(count) {
        const badge = document.querySelector('.navbar .position-relative .badge');
        if (badge) {
            badge.textContent = count;
            badge.classList.toggle('d-none', count <= 0);
        }
    }


    // ===========================
    // API Call Functions
    // ===========================

    window.addToCart = function(productId, quantity = 1) {
        showLoading();
        fetch('/carrito/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCSRFToken() },
            body: JSON.stringify({ producto_id: productId, cantidad: quantity })
        })
        .then(res => res.json())
        .then(data => {
            showLoading(false);
            if (data.success) {
                showAlert('success', data.message || 'Producto agregado.');
                updateCartBadge(data.cart_count);
            } else {
                showAlert('danger', data.message || 'Error al agregar.');
            }
        }).catch(() => {
            showLoading(false);
            showAlert('danger', 'Error de conexión.');
        });
    };

    window.toggleWishlist = function(productId, button) {
        if (!document.body.hasAttribute('data-user-logged-in')) {
            showAlert('warning', 'Debes iniciar sesión para usar la lista de deseos.');
            return;
        }
        const icon = button.querySelector('i');
        fetch('/perfil/wishlist/toggle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCSRFToken() },
            body: JSON.stringify({ producto_id: productId })
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showAlert('success', data.message);
                icon.classList.toggle('fas', data.added);
                icon.classList.toggle('far', !data.added);
                button.classList.toggle('active', data.added);
            } else {
                showAlert('danger', data.message);
            }
        }).catch(() => showAlert('danger', 'Error de conexión.'));
    };

    // ===========================
    // Initializer Functions
    // ===========================

    function initHomepageSwipers() {
        if (typeof Swiper === 'undefined') return;

        // Product Carousels
        document.querySelectorAll('.product-swiper').forEach(container => {
            new Swiper(container, {
                loop: false,
                spaceBetween: 16,
                pagination: { el: container.querySelector('.swiper-pagination'), clickable: true },
                navigation: { nextEl: container.querySelector('.swiper-button-next'), prevEl: container.querySelector('.swiper-button-prev') },
                breakpoints: {
                    320: { slidesPerView: 1.4, spaceBetween: 10 },
                    480: { slidesPerView: 2.2, spaceBetween: 15 },
                    768: { slidesPerView: 3, spaceBetween: 20 },
                    992: { slidesPerView: 4, spaceBetween: 25 }
                }
            });
        });

        // Reviews Carousel
        const reviewsSwiper = document.querySelector('.reviews-swiper');
        if (reviewsSwiper) {
            new Swiper(reviewsSwiper, {
                loop: true,
                slidesPerView: 1.2,
                spaceBetween: 16,
                centeredSlides: true,
                autoplay: {
                    delay: 5000,
                    disableOnInteraction: false,
                },
                pagination: {
                    el: reviewsSwiper.querySelector('.swiper-pagination'),
                    clickable: true,
                },
                breakpoints: {
                    768: { slidesPerView: 2.5, spaceBetween: 24 },
                    992: { slidesPerView: 3, spaceBetween: 30 },
                }
            });
        }
    }

    function initSearchOverlay() {
        const searchOverlay = document.getElementById('search-overlay');
        if (!searchOverlay) return;

        const searchToggles = document.querySelectorAll('[data-search-toggle]');
        const searchClose = document.getElementById('search-close-btn');
        const searchInput = searchOverlay.querySelector('.search-overlay-input');
        
        const openSearch = (e) => {
            e.preventDefault();
            searchOverlay.classList.add('is-visible');
            document.body.style.overflow = 'hidden';
            setTimeout(() => searchInput.focus(), 300);
        };
        const closeSearch = () => {
            searchOverlay.classList.remove('is-visible');
            document.body.style.overflow = '';
        };

        searchToggles.forEach(toggle => toggle.addEventListener('click', openSearch));
        searchClose.addEventListener('click', closeSearch);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && searchOverlay.classList.contains('is-visible')) {
                closeSearch();
            }
        });
    }

    function initProductFilters() {
        const plpContainer = document.getElementById('product-grid-container');
        if (!plpContainer) return;

        const mainContainer = plpContainer.closest('.col-md-9') || document.body;
        const paginationContainer = document.getElementById('pagination-container');
        const sortSelect = document.getElementById('sortSelect');
        const filterSidebar = document.querySelector('.col-md-3');

        const fetchProducts = async (url, isPopState = false) => {
            mainContainer.classList.add('is-loading');
            plpContainer.style.minHeight = '500px';

            try {
                const response = await fetch(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
                if (!response.ok) throw new Error('Network response was not ok');
                const data = await response.json();
                
                plpContainer.innerHTML = data.products_html;
                paginationContainer.innerHTML = data.pagination_html;
                
                const totalElement = mainContainer.querySelector('.d-flex.justify-content-between .text-muted');
                if (totalElement) totalElement.textContent = `${data.total_products} productos`;

                if (!isPopState) {
                    history.pushState({ path: url }, '', url);
                }
                mainContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });

            } catch (error) {
                console.error('Error fetching products:', error);
                plpContainer.innerHTML = '<div class="alert alert-danger">Error al cargar los productos.</div>';
            } finally {
                mainContainer.classList.remove('is-loading');
                plpContainer.style.minHeight = '';
            }
        };

        if(sortSelect) sortSelect.addEventListener('change', () => {
            const url = new URL(window.location.href);
            url.searchParams.set('sort', sortSelect.value);
            url.searchParams.set('page', 1);
            fetchProducts(url.toString());
        });

        if(filterSidebar) filterSidebar.addEventListener('click', e => {
            const link = e.target.closest('a');
            if (link && link.href) { e.preventDefault(); fetchProducts(link.href); }
        });

        paginationContainer.addEventListener('click', e => {
            const link = e.target.closest('a.page-link');
            if (link && link.href) { e.preventDefault(); fetchProducts(link.href); }
        });

        window.addEventListener('popstate', e => {
            if (e.state && e.state.path) fetchProducts(e.state.path, true);
        });
    }

    function initBottomNav() {
        const bottomNav = document.querySelector('.bottom-nav');
        if (!bottomNav) return;

        const currentPath = window.location.pathname;
        bottomNav.querySelectorAll('.bottom-nav__link').forEach(link => {
            const linkPath = new URL(link.href).pathname;
            link.classList.toggle('is-active', linkPath === currentPath);
        });
    }

    // ===========================
    // Main Initialization
    // ===========================

    document.addEventListener('DOMContentLoaded', function() {
        initHomepageSwipers();
        initSearchOverlay();
        initProductFilters();
        initBottomNav();

        document.addEventListener('click', function(e) {
            const addToCartBtn = e.target.closest('.add-to-cart');
            if (addToCartBtn) {
                e.preventDefault();
                addToCartBtn.disabled = true;
                window.addToCart(addToCartBtn.dataset.productId, 1);
                setTimeout(() => { addToCartBtn.disabled = false; }, 1000);
            }

            const wishlistBtn = e.target.closest('.add-to-wishlist');
            if (wishlistBtn) {
                e.preventDefault();
                window.toggleWishlist(wishlistBtn.dataset.productId, wishlistBtn);
            }
        });
    });

})();
