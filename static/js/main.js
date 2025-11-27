document.addEventListener('DOMContentLoaded', function () {

    const csrfToken = document.querySelector('meta[name="csrf-token"]').getAttribute('content');

    /**
     * Generic Fetch API helper
     * @param {string} url - The endpoint URL.
     * @param {object} body - The request body.
     * @param {function} onSuccess - Success callback.
     * @param {function} onError - Error callback.
     */
    async function fetchAPI(url, body, onSuccess, onError) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrfToken
                },
                body: JSON.stringify(body),
            });
            const data = await response.json();
            if (data.success) {
                if (onSuccess) onSuccess(data);
            } else {
                throw new Error(data.message || 'An unknown error occurred.');
            }
        } catch (error) {
            console.error('API Error:', error);
            if (onError) onError(error);
            // You can add a user-facing notification here, e.g., a toast.
            alert(`Error: ${error.message}`);
        }
    }

    /**
     * Add to Cart functionality
     */
    document.body.addEventListener('click', function(e) {
        const addToCartButton = e.target.closest('.add-to-cart');
        if (addToCartButton) {
            e.preventDefault();
            const productId = addToCartButton.dataset.productId;
            
            fetchAPI(
                '/cart/add',
                { producto_id: productId, cantidad: 1 },
                (data) => {
                    // Update all cart badges
                    if (typeof updateCartBadges === 'function') {
                        updateCartBadges(data.cart_count);
                    }
                    // Optionally, show a success toast/modal
                    alert(data.message || 'Producto añadido');
                }
            );
        }
    });

    /**
     * Swiper Initializations
     */
    const isDesktop = window.innerWidth >= 768;

    if (document.getElementById('hero-swiper')) {
        new Swiper('#hero-swiper', {
            loop: true,
            autoplay: isDesktop ? { delay: 7000, disableOnInteraction: false } : false,
            pagination: { el: '.swiper-pagination', clickable: true },
        });
    }

    if (!isDesktop) {
        if (document.getElementById('ofertas-swiper')) {
            new Swiper('#ofertas-swiper', {
                slidesPerView: 2.2, spaceBetween: 16, freeMode: true,
            });
        }
        if (document.getElementById('destacados-swiper')) {
            new Swiper('#destacados-swiper', {
                slidesPerView: 2.2, spaceBetween: 16, freeMode: true,
            });
        }
    }

    if (document.querySelector('.reviews-swiper')) {
        new Swiper('.reviews-swiper', {
            slidesPerView: 1.2, spaceBetween: 16, freeMode: true,
            pagination: { el: '.swiper-pagination', clickable: true },
            breakpoints: {
                768: { slidesPerView: 2, spaceBetween: 24 },
                1200: { slidesPerView: 3, spaceBetween: 24 },
            }
        });
    }

    if (document.querySelector('.product-gallery-swiper')) {
        new Swiper('.product-gallery-swiper', {
            loop: true,
            pagination: { el: '.swiper-pagination', clickable: true },
        });
    }
});
