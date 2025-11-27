"""Checkout routes."""
from flask import render_template, request, redirect, url_for, flash, session, jsonify, current_app
from flask_wtf.csrf import generate_csrf
from flask_login import login_required, current_user
from app.blueprints.checkout import checkout_bp
from app.models.product import Producto
from app.models.order import Compra
from app.models.notification import Notificacion
from app.models.coupon import Cupon
from app.extensions import db
from app.services.payment_service import (
    process_paypal_payment,
    process_payu_payment,
    process_paymentez_payment,
    process_datafast_payment,
    process_deuna_payment,
    process_bank_transfer_payment,
    process_transfer_voucher_payment
)
import os
from werkzeug.utils import secure_filename
from datetime import datetime


@checkout_bp.route('/')
@login_required
def index():
    """Checkout page."""
    cart_session_items = session.get('cart', [])

    if not cart_session_items:
        flash('Su carrito está vacío.', 'warning')
        return redirect(url_for('shop.index'))

    # Get products and calculate totals
    cart_items = []
    subtotal = 0
    stock_errors = []

    for item in cart_session_items:
        producto = Producto.query.get(item['id'])
        if producto:
            if not producto.is_virtual() and not producto.tiene_stock(item['cantidad']):
                stock_errors.append(f"{producto.titulo} no tiene suficiente stock.")
                continue

            precio = producto.get_price()
            item_total = precio * item['cantidad']
            cart_items.append({
                'producto': producto,
                'cantidad': item['cantidad'],
                'precio': precio,
                'total': item_total
            })
            subtotal += item_total

    if stock_errors:
        for error in stock_errors:
            flash(error, 'error')
        return redirect(url_for('cart.index'))

    from app.models.comercio import Comercio
    config = Comercio.get_config()
    tax = config.calculate_tax(subtotal)
    shipping = 0
    total = subtotal + tax + shipping

    cart_summary = {
        'subtotal': subtotal,
        'tax': tax,
        'shipping': shipping,
        'total': total
    }
    
    # Generate CSRF token to be available for AJAX calls
    checkout_csrf_token = generate_csrf()

    return render_template('checkout/checkout.html',
                         cart_items=cart_items,
                         cart_summary=cart_summary,
                         app_config=current_app.config,
                         checkout_csrf_token=checkout_csrf_token)


@checkout_bp.route('/address-validation', methods=['POST'])
@login_required
def address_validation():
    """Validates user info and geolocated address, then returns shipping options."""
    data = request.get_json()
    current_app.logger.info(f"Received data for address validation: {data}")

    if not data:
        return jsonify({'success': False, 'message': 'No se recibieron datos.'}), 400

    # New validation logic for geo-data
    errors = {}
    required_fields = ['email', 'nombre', 'telefono', 'latitude', 'longitude', 'formatted_address']
    for field in required_fields:
        if not data.get(field):
            errors[field] = f'El campo {field} es requerido.'

    if not data.get('formatted_address', '').strip() or not data.get('latitude'):
        errors['map'] = 'Por favor, selecciona una ubicación válida en el mapa.'

    if errors:
        current_app.logger.error(f"Address validation failed. Errors: {errors}")
        return jsonify({'success': False, 'errors': errors}), 400

    # Store valid address data in session
    session['shipping_address'] = {
        'email': data.get('email'),
        'nombre': data.get('nombre'),
        'telefono': data.get('telefono'),
        'latitude': data.get('latitude'),
        'longitude': data.get('longitude'),
        'formatted_address': data.get('formatted_address')
    }

    # TODO: Implement real shipping calculation based on address/coordinates
    shipping_options = [
        {'id': 'estandar', 'name': 'Servientrega Estándar', 'details': '5-7 días hábiles', 'cost': 5.00},
        {'id': 'expreso', 'name': 'Servientrega Expreso', 'details': '1-2 días hábiles', 'cost': 10.00},
    ]
    
    session['shipping_options'] = shipping_options
    session.modified = True

    return jsonify({
        'success': True,
        'shipping_html': render_template('checkout/_shipping_options.html', shipping_options=shipping_options)
    })


@checkout_bp.route('/select-shipping', methods=['POST'])
@login_required
def select_shipping():
    """Selects a shipping method and returns payment options."""
    data = request.get_json()
    shipping_id = data.get('shipping_method')

    if not shipping_id:
        return jsonify({'success': False, 'message': 'No se seleccionó ningún método de envío.'}), 400

    shipping_options = session.get('shipping_options', [])
    selected_option = next((opt for opt in shipping_options if opt['id'] == shipping_id), None)

    if not selected_option:
        return jsonify({'success': False, 'message': 'Método de envío no válido.'}), 400

    # Store selected shipping method
    session['selected_shipping'] = selected_option

    # Recalculate totals
    subtotal = 0
    cart_items = session.get('cart', [])
    for item in cart_items:
        producto = Producto.query.get(item['id'])
        if producto:
            subtotal += producto.get_price() * item['cantidad']
    
    shipping_cost = selected_option['cost']
    total = subtotal + shipping_cost
    
    session['checkout_totals'] = {'subtotal': subtotal, 'shipping': shipping_cost, 'total': total}
    session.modified = True

    # Use the full list of available payment methods, derived from process()
    payment_methods = [
        {'id': 'paymentez', 'name': 'Paymentez (Tarjeta Crédito/Débito)', 'icon': None},
        {'id': 'paypal', 'name': 'PayPal', 'icon': None},
        {'id': 'transferencia', 'name': 'Transferencia Bancaria Directa', 'icon': None},
        {'id': 'transferencia_comprobante', 'name': 'Transferencia con Comprobante', 'icon': None},
        {'id': 'payu', 'name': 'PayU', 'icon': None},
        {'id': 'datafast', 'name': 'Datafast', 'icon': None},
        {'id': 'deuna', 'name': 'DeUna!', 'icon': None}
    ]

    return jsonify({
        'success': True,
        'payment_html': render_template('checkout/_payment_options.html', payment_methods=payment_methods),
        'totals': {
            'shipping': f'${shipping_cost:.2f}',
            'total': f'${total:.2f}'
        }
    })


@checkout_bp.route('/process', methods=['POST'])
@login_required
def process():
    """Process final checkout submission from accordion steps."""
    # Data now comes from the session, populated by the AJAX steps
    shipping_address = session.get('shipping_address')
    selected_shipping = session.get('selected_shipping')
    payment_method = request.form.get('payment_method')

    # Validate that the previous steps were completed
    if not all([shipping_address, selected_shipping, payment_method]):
        flash('Tu sesión de checkout ha expirado o está incompleta. Por favor, intenta de nuevo.', 'error')
        return redirect(url_for('checkout.index'))

    cart_items = session.get('cart', [])
    if not cart_items:
        flash('Tu carrito está vacío.', 'warning')
        return redirect(url_for('shop.index'))

    # Stock validation (existing logic is good)
    stock_errors = []
    try:
        for item in cart_items:
            producto = Producto.query.with_for_update().get(item['id'])
            if producto and not producto.is_virtual() and not producto.tiene_stock(item['cantidad']):
                stock_errors.append(f"{producto.titulo} ya no tiene suficiente stock.")
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        flash(f'Error al validar inventario: {str(e)}', 'error')
        return redirect(url_for('cart.index'))

    if stock_errors:
        for error in stock_errors:
            flash(error, 'error')
        return redirect(url_for('cart.index'))

    # Coupon re-validation (existing logic is good)
    cupon_info = session.get('applied_coupon', None)
    if cupon_info:
        from app.models.comercio import Comercio
        subtotal = 0
        for item in cart_items:
            producto = Producto.query.get(item['id'])
            if producto:
                subtotal += producto.get_price() * item['cantidad']
        cupon = Cupon.query.get(cupon_info.get('id'))
        if cupon:
            is_valid, message = cupon.is_valid(subtotal)
            if not is_valid:
                session.pop('applied_coupon', None)
                session.modified = True
                flash(f'Cupón removido: {message}', 'warning')
                return redirect(url_for('checkout.index'))

    # Prepare order data from session and form
    order_data = {
        'user_id': current_user.id,
        'cart_items': cart_items,
        'direccion': shipping_address.get('formatted_address'),
        'ciudad': '', # Part of formatted_address now
        'pais': 'Ecuador', # Restore this field as downstream services may depend on it
        'telefono': shipping_address.get('telefono'),
        'metodo': payment_method,
        'shipping_info': selected_shipping,
        'coordenadas': f"{shipping_address.get('latitude')},{shipping_address.get('longitude')}"
    }

    # Process payment (existing logic is good)
    payment_methods = {
        'paypal': process_paypal_payment,
        'payu': process_payu_payment,
        'paymentez': process_paymentez_payment,
        'datafast': process_datafast_payment,
        'deuna': process_deuna_payment,
        'transferencia': process_bank_transfer_payment,
        'transferencia_comprobante': process_transfer_voucher_payment
    }
    
    payment_handler = payment_methods.get(payment_method)
    if payment_handler:
        # Clear session data now that we are heading to payment
        session.pop('shipping_address', None)
        session.pop('selected_shipping', None)
        session.pop('checkout_totals', None)
        session.pop('shipping_options', None)
        return payment_handler(order_data)
    else:
        flash('Método de pago no válido.', 'error')
        return redirect(url_for('checkout.index'))


@checkout_bp.route('/validate-coupon', methods=['POST'])
@login_required
def validate_coupon():
    """Validate coupon code and return discount."""
    try:
        data = request.get_json()
        codigo = data.get('codigo', '').strip().upper()
        monto = float(data.get('monto', 0))

        if not codigo:
            return jsonify({
                'success': False,
                'message': 'Código de cupón requerido'
            }), 400

        # Find coupon
        cupon = Cupon.query.filter_by(codigo=codigo).first()

        if not cupon:
            return jsonify({
                'success': False,
                'message': 'Cupón no válido o no existe'
            })

        # Validate coupon
        is_valid, message = cupon.is_valid(monto)

        if not is_valid:
            return jsonify({
                'success': False,
                'message': message
            })

        # Calculate discount
        descuento = cupon.calculate_discount(monto)

        # Save coupon in session for later use
        session['applied_coupon'] = {
            'codigo': codigo,
            'id': cupon.id,
            'descuento': descuento
        }
        session.modified = True

        return jsonify({
            'success': True,
            'message': f'¡Cupón aplicado! {message}',
            'descuento': round(descuento, 2),
            'tipo': cupon.tipo,
            'valor': cupon.valor
        })

    except Exception as e:
        return jsonify({
            'success': False,
            'message': f'Error al validar cupón: {str(e)}'
        }), 500


@checkout_bp.route('/paypal/execute')
@login_required
def paypal_execute():
    """Execute PayPal payment after user approval."""
    import paypalrestsdk
    from app.services.payment_service import configure_paypal, create_order_from_cart

    payment_id = request.args.get('paymentId')
    payer_id = request.args.get('PayerID')

    if not payment_id or not payer_id:
        flash('Información de pago incompleta.', 'error')
        return redirect(url_for('cart.index'))

    try:
        # Configure PayPal and execute payment
        configure_paypal()
        payment = paypalrestsdk.Payment.find(payment_id)

        if payment.execute({"payer_id": payer_id}):
            # Get cart and create order
            cart_items = session.get('cart', [])

            if cart_items:
                # Get user's address (we should save this during checkout, for now use default)
                direccion = session.get('checkout_direccion', 'Pendiente')
                pais = session.get('checkout_pais', 'Ecuador')

                # Get coupon from session
                cupon_info = session.get('applied_coupon', None)

                # Create order with completed status
                success, message, orders = create_order_from_cart(
                    current_user.id,
                    cart_items,
                    direccion,
                    pais,
                    'paypal',
                    payment_id,
                    estado='procesando',
                    cupon_info=cupon_info
                )

                if not success:
                    flash(f'Pago completado pero error al crear orden: {message}', 'warning')
                    return redirect(url_for('account.orders'))

                # Clear cart and session data
                session['cart'] = []
                session.pop('checkout_direccion', None)
                session.pop('checkout_pais', None)
                session.pop('applied_coupon', None)
                session.modified = True

                flash('¡Pago completado exitosamente!', 'success')
                return redirect(url_for('checkout.success'))
            else:
                flash('Carrito vacío.', 'warning')
                return redirect(url_for('shop.index'))
        else:
            flash(f'Error al procesar el pago: {payment.error}', 'error')
            return redirect(url_for('cart.index'))

    except Exception as e:
        flash(f'Error al procesar el pago con PayPal: {str(e)}', 'error')
        return redirect(url_for('cart.index'))


@checkout_bp.route('/success')
@login_required
def success():
    """Payment success page."""
    # Clear cart
    session['cart'] = []
    session.modified = True

    flash('¡Compra realizada exitosamente!', 'success')
    return render_template('checkout/success.html')


@checkout_bp.route('/cancel')
@login_required
def cancel():
    """Payment cancelled page."""
    flash('Pago cancelado.', 'warning')
    return redirect(url_for('cart.index'))


@checkout_bp.route('/upload_voucher', methods=['POST'])
@login_required
def upload_voucher():
    """Handle voucher upload for bank transfer."""
    order_id = request.form.get('order_id')
    referencia = request.form.get('referencia', '')

    if 'comprobante' not in request.files:
        flash('No se seleccionó ningún archivo.', 'error')
        return redirect(url_for('checkout.index'))

    file = request.files['comprobante']

    if file.filename == '':
        flash('No se seleccionó ningún archivo.', 'error')
        return redirect(url_for('checkout.index'))

    # Validate file type
    allowed_extensions = {'png', 'jpg', 'jpeg', 'pdf', 'txt'}
    file_ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''

    if file_ext not in allowed_extensions:
        flash('Tipo de archivo no permitido. Use PNG, JPG, PDF o TXT.', 'error')
        return redirect(url_for('checkout.index'))

    # Create uploads directory if it doesn't exist
    upload_folder = os.path.join('app', 'static', 'uploads', 'vouchers')
    os.makedirs(upload_folder, exist_ok=True)

    # Generate unique filename
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = secure_filename(f"{current_user.id}_{timestamp}_{file.filename}")
    filepath = os.path.join(upload_folder, filename)

    try:
        # Save file
        file.save(filepath)

        # Create order with pending status
        cart_items = session.get('cart', [])

        if cart_items:
            from app.services.payment_service import create_order_from_cart
            from app.models.comercio import Comercio

            # Calculate total
            subtotal = 0
            for item in cart_items:
                producto = Producto.query.get(item['id'])
                if producto:
                    subtotal += producto.get_price() * item['cantidad']

            config = Comercio.get_config()
            tax = config.calculate_tax(subtotal)
            shipping = config.envioNacional
            total = subtotal + tax + shipping

            # Get user address from form or use default
            direccion = request.form.get('direccion', 'Pendiente')
            pais = request.form.get('pais', 'Ecuador')

            # Get coupon from session
            cupon_info = session.get('applied_coupon', None)

            # Create order
            success, message, orders = create_order_from_cart(
                current_user.id,
                cart_items,
                direccion,
                pais,
                'transferencia_comprobante',
                order_id or f"ORD-{current_user.id}-{int(datetime.now().timestamp())}",
                estado='pendiente',
                cupon_info=cupon_info
            )

            if not success:
                flash(f'Error al crear la orden: {message}', 'error')
                return redirect(url_for('checkout.index'))

            # TODO: Could add a Message/Log model to track voucher uploads
            # For now, the voucher is saved and the order is created with pending status

            # Clear cart and coupon
            session['cart'] = []
            session.pop('applied_coupon', None)
            session.modified = True

            flash('Comprobante subido exitosamente. Su pedido será procesado en 24-48 horas.', 'success')
            return redirect(url_for('checkout.success'))
        else:
            flash('Carrito vacío.', 'error')
            return redirect(url_for('shop.index'))

    except Exception as e:
        flash(f'Error al subir el comprobante: {str(e)}', 'error')
        return redirect(url_for('checkout.index'))


# ==================== PAYMENT WEBHOOKS/IPN ====================

@checkout_bp.route('/webhook/paypal', methods=['POST'])
def paypal_ipn():
    """PayPal IPN (Instant Payment Notification) handler."""
    from app.services.payment_service import process_paypal_ipn

    # Get IPN data from request
    ipn_data = request.form.to_dict()

    # Log IPN for debugging
    current_app.logger.info(f"PayPal IPN received: {ipn_data}")

    # Process IPN
    success, message = process_paypal_ipn(ipn_data)

    if success:
        current_app.logger.info(f"PayPal IPN processed successfully: {message}")
        return "OK", 200
    else:
        current_app.logger.error(f"PayPal IPN processing failed: {message}")
        return "ERROR", 400


@checkout_bp.route('/webhook/payu/confirmation', methods=['POST'])
def payu_confirmation():
    """PayU confirmation webhook handler."""
    from app.services.payment_service import process_payu_confirmation

    # Get confirmation data from request (can be GET or POST)
    data = request.form.to_dict() if request.method == 'POST' else request.args.to_dict()

    # Log confirmation
    current_app.logger.info(f"PayU confirmation received: {data}")

    # Process confirmation
    success, message = process_payu_confirmation(data)

    if success:
        current_app.logger.info(f"PayU confirmation processed: {message}")
        return "OK", 200
    else:
        current_app.logger.error(f"PayU confirmation failed: {message}")
        return "ERROR", 400


@checkout_bp.route('/webhook/payu/response', methods=['GET', 'POST'])
def payu_response():
    """PayU response page (user is redirected here after payment)."""
    # Get response data
    data = request.form.to_dict() if request.method == 'POST' else request.args.to_dict()

    # Log response
    current_app.logger.info(f"PayU response received: {data}")

    # Check transaction state
    state_pol = data.get('state_pol', '')
    response_message = data.get('response_message_pol', '')

    if state_pol == '4':  # Approved
        flash('¡Pago aprobado! Su pedido ha sido procesado exitosamente.', 'success')
        return redirect(url_for('checkout.success'))
    elif state_pol == '7':  # Pending
        flash('Su pago está pendiente de confirmación. Le notificaremos cuando se procese.', 'info')
        return redirect(url_for('checkout.success'))
    else:  # Declined or failed
        flash(f'El pago no fue aprobado: {response_message}', 'error')
        return redirect(url_for('checkout.index'))


@checkout_bp.route('/webhook/paymentez', methods=['POST'])
def paymentez_webhook():
    """Paymentez webhook handler."""
    from app.services.payment_service import process_paymentez_webhook

    # Get webhook data
    data = request.get_json()

    # Log webhook
    current_app.logger.info(f"Paymentez webhook received: {data}")

    # Process webhook
    success, message = process_paymentez_webhook(data)

    if success:
        current_app.logger.info(f"Paymentez webhook processed: {message}")
        return jsonify({'status': 'success'}), 200
    else:
        current_app.logger.error(f"Paymentez webhook failed: {message}")
        return jsonify({'status': 'error', 'message': message}), 400


@checkout_bp.route('/webhook/datafast', methods=['POST', 'GET'])
def datafast_callback():
    """Datafast callback/response handler."""
    from app.services.payment_service import process_datafast_callback

    # Get callback data (can be GET or POST depending on Datafast config)
    data = request.form.to_dict() if request.method == 'POST' else request.args.to_dict()

    # Log callback
    current_app.logger.info(f"Datafast callback received: {data}")

    # Process callback
    success, message = process_datafast_callback(data)

    response_code = data.get('cd_response', '')

    if response_code == '00':  # Approved
        flash('¡Pago aprobado! Su pedido ha sido procesado exitosamente.', 'success')
        return redirect(url_for('checkout.success'))
    else:
        flash(f'El pago no fue aprobado. Código: {response_code}', 'error')
        return redirect(url_for('checkout.index'))
