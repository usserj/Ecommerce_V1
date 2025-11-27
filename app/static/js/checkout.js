(function () {
    'use strict';

    /**
     * Get CSRF token from a global window variable set in the template.
     */
    function getCSRFToken() {
        if (typeof window.CSRF_TOKEN !== 'undefined') {
            return window.CSRF_TOKEN;
        }
        console.error('CSRF token not found on window object. Make sure it is passed from the backend.');
        return '';
    }

    document.addEventListener('DOMContentLoaded', function () {
        const accordion = document.getElementById('checkout-accordion');
        if (!accordion) return;

        // --- MAP INITIALIZATION AND LOGIC ---
        function initMap() {
            const mapContainer = document.getElementById('map-container');
            if (!mapContainer) return;

            const continueBtn = document.getElementById('confirm-address-btn');
            const recenterBtn = document.getElementById('recenter-map-btn');

            if (continueBtn) continueBtn.disabled = true;

            const defaultLocation = { lat: -0.180653, lng: -78.467834 }; // Quito
            const addressDisplay = document.getElementById('address-display');
            const latInput = document.getElementById('latitude');
            const lngInput = document.getElementById('longitude');
            const formattedAddressInput = document.getElementById('formatted_address');
            const mapWrapper = document.querySelector('.map-wrapper');

            let map, geocoder, debounceTimer;

            const createMap = (position) => {
                map = new google.maps.Map(mapContainer, {
                    center: position,
                    zoom: 17,
                    disableDefaultUI: true,
                    zoomControl: true,
                    gestureHandling: 'greedy'
                });
                geocoder = new google.maps.Geocoder();
                updateAddressFromMapCenter();

                map.addListener('dragstart', () => mapWrapper.classList.add('is-dragging'));
                map.addListener('dragend', () => {
                    mapWrapper.classList.remove('is-dragging');
                    clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(updateAddressFromMapCenter, 500);
                });
            };

            const updateAddressFromMapCenter = () => {
                const center = map.getCenter();
                if (latInput) latInput.value = center.lat();
                if (lngInput) lngInput.value = center.lng();

                addressDisplay.classList.add('is-loading');
                addressDisplay.innerHTML = '<small class="text-muted">Actualizando dirección...</small>';
                if (continueBtn) continueBtn.disabled = true;

                geocoder.geocode({ location: center }, (results, status) => {
                    addressDisplay.classList.remove('is-loading');
                    if (status === 'OK' && results[0]) {
                        addressDisplay.textContent = results[0].formatted_address;
                        if(formattedAddressInput) formattedAddressInput.value = results[0].formatted_address;
                        if (continueBtn) continueBtn.disabled = false;
                    } else {
                        console.error('Error de Geocodificación de Google Maps: ' + status);
                        addressDisplay.innerHTML = '<span class="text-danger">No se pudo determinar la dirección. Por favor, revisa la consola para ver el error.</span>';
                        if(formattedAddressInput) formattedAddressInput.value = '';
                        if (continueBtn) continueBtn.disabled = true;
                    }
                });
            };
            
            const goToCurrentLocation = () => {
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (pos) => {
                            const currentLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                            if (map) {
                                map.setCenter(currentLocation);
                                setTimeout(updateAddressFromMapCenter, 500);
                            }
                        },
                        () => {
                            alert('No se pudo obtener tu ubicación. Asegúrate de haber concedido los permisos.');
                        }
                    );
                }
            };

            if (recenterBtn) {
                recenterBtn.addEventListener('click', goToCurrentLocation);
            }

            if (typeof google !== 'undefined' && typeof google.maps !== 'undefined') {
                 if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (pos) => createMap({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                        () => createMap(defaultLocation)
                    );
                } else {
                    createMap(defaultLocation);
                }
            } else {
                if(mapContainer){
                    mapContainer.innerHTML = '<div class="alert alert-danger">No se pudo cargar Google Maps. Verifica la API Key y tu conexión.</div>';
                }
            }
        }
        
        initMap();

        // --- ACCORDION & FORM SUBMISSION LOGIC ---
        const steps = {
            info: document.getElementById('step-information'),
            shipping: document.getElementById('step-shipping'),
            payment: document.getElementById('step-payment')
        };
        
        const addressForm = document.getElementById('address-form');

        const setActiveStep = (stepKey) => {
            Object.keys(steps).forEach(key => {
                const step = steps[key];
                if (!step) return;
                if (key === stepKey) {
                    step.classList.add('is-active');
                    step.classList.remove('is-disabled');
                } else if (!step.classList.contains('is-completed')) {
                    step.classList.add('is-disabled');
                    step.classList.remove('is-active');
                } else {
                    step.classList.remove('is-active');
                }
            });
        };
        const completeStep = (stepKey, summaryData, onEdit) => {
            const stepEl = steps[stepKey];
            if (!stepEl) return;
            stepEl.classList.add('is-completed');
            stepEl.classList.remove('is-active');
            let summary = stepEl.querySelector('.step-summary');
            if (!summary) {
                summary = document.createElement('div');
                summary.className = 'step-summary';
                stepEl.querySelector('.accordion-header').insertAdjacentElement('afterend', summary);
            }
            summary.innerHTML = Object.values(summaryData).map(val => `<div>${val}</div>`).join('');
            let editBtn = stepEl.querySelector('.edit-step-btn');
            if (!editBtn) {
                editBtn = document.createElement('a');
                editBtn.href = '#';
                editBtn.className = 'edit-step-btn';
                editBtn.textContent = 'Editar';
                stepEl.querySelector('.accordion-header').appendChild(editBtn);
                editBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    onEdit();
                });
            }
        };
        const clearErrors = (form) => {
            if (!form) return;
            form.querySelectorAll('.invalid-feedback').forEach(el => el.remove());
            form.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
        };
        const showErrors = (form, errors) => {
            if (!form) return;
            clearErrors(form);
            for (const field in errors) {
                const input = form.querySelector(`[name="${field}"]`);
                if (input) {
                    input.classList.add('is-invalid');
                    const errorEl = document.createElement('div');
                    errorEl.className = 'invalid-feedback d-block';
                    errorEl.textContent = errors[field];
                    input.parentNode.appendChild(errorEl);
                }
            }
        };
        const updateOrderSummary = (totals) => {
            const shippingEl = document.getElementById('summary-shipping');
            const totalEl = document.getElementById('summary-total');
            if (totals.shipping && shippingEl) shippingEl.textContent = totals.shipping;
            if (totals.total && totalEl) totalEl.textContent = totals.total;
        };
        const showLoadingButton = (button, show = true, originalText = 'Continuar') => {
            if(!button) return;
            if (show) {
                button.disabled = true;
                button.innerHTML = `<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Cargando...`;
            } else {
                button.disabled = false;
                button.innerHTML = originalText;
            }
        };

        // --- EVENT LISTENERS ---
        const confirmAddressBtn = document.getElementById('confirm-address-btn');
        if (confirmAddressBtn && addressForm) {
            confirmAddressBtn.addEventListener('click', async () => {
                const submitBtn = confirmAddressBtn;
                showLoadingButton(submitBtn, true, 'Confirmar Dirección y Continuar');
                clearErrors(addressForm);
                
                const formData = new FormData(addressForm);
                const data = Object.fromEntries(formData.entries());

                if (!data.latitude || !data.longitude || !data.formatted_address) {
                    alert('Por favor, espera a que se determine una dirección válida en el mapa antes de continuar.');
                    showLoadingButton(submitBtn, false, 'Confirmar Dirección y Continuar');
                    return;
                }
                
                try {
                    const response = await fetch('/checkout/address-validation', {
                        method: 'POST',
                        headers: { 
                            'Content-Type': 'application/json', 
                            'X-Requested-With': 'XMLHttpRequest',
                            'X-CSRFToken': getCSRFToken()
                        },
                        body: JSON.stringify(data)
                    });
                    const result = await response.json();
                    if (!response.ok) {
                        if (result.errors) showErrors(addressForm, result.errors);
                        else alert(result.message || 'Ocurrió un error.');
                        return;
                    }
                    steps.shipping.querySelector('.accordion-content').innerHTML = result.shipping_html;
                    completeStep('info', { email: data.email, address: data.formatted_address }, () => setActiveStep('info'));
                    setActiveStep('shipping');
                } catch (err) {
                    alert('Error de conexión. Por favor, intente de nuevo.');
                } finally {
                    showLoadingButton(submitBtn, false, 'Confirmar Dirección y Continuar');
                }
            });
        }

        steps.shipping.addEventListener('submit', async (e) => {
            if (e.target.id !== 'shipping-form') return;
            e.preventDefault();
            const form = e.target;
            const submitBtn = form.querySelector('button[type="submit"]');
            showLoadingButton(submitBtn, true, 'Continuar con el Pago');
            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());
            try {
                const response = await fetch('/checkout/select-shipping', {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json', 
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRFToken': getCSRFToken()
                     },
                    body: JSON.stringify(data)
                });
                const result = await response.json();
                if (!response.ok) {
                    alert(result.message || 'Ocurrió un error.');
                    return;
                }
                
                const paymentContent = steps.payment.querySelector('.accordion-content');
                paymentContent.innerHTML = result.payment_html;

                // **CSRF FIX FOR FINAL SUBMISSION**
                // Inject the hidden CSRF token into the newly added payment form
                const paymentForm = document.getElementById('payment-form');
                if (paymentForm) {
                    const csrfInput = document.createElement('input');
                    csrfInput.type = 'hidden';
                    csrfInput.name = 'csrf_token';
                    csrfInput.value = getCSRFToken(); // Use existing helper
                    paymentForm.appendChild(csrfInput);
                }

                updateOrderSummary(result.totals);
                const selectedOption = form.querySelector('input[name="shipping_method"]:checked + label .option-name').textContent;
                completeStep('shipping', { method: selectedOption }, () => setActiveStep('shipping'));
                setActiveStep('payment');
            } catch (err) {
                alert('Error de conexión. Por favor, intente de nuevo.');
            } finally {
                showLoadingButton(submitBtn, false, 'Continuar con el Pago');
            }
        });

        steps.payment.addEventListener('submit', (e) => {
            if (e.target.id !== 'payment-form') return;
            const submitBtn = e.target.querySelector('button[type="submit"]');
            showLoadingButton(submitBtn, true, 'Finalizar Pedido y Pagar');
        });
    });
})();
