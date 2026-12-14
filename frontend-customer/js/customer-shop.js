(() => {
  "use strict";

  const API = window.CASSIE_API_URL;
  const CART_KEY = "cassiesSpaCart";
  let products = [];
  let cart = loadCart();
  let currentTab = "shop";

  const $ = id => document.getElementById(id);
  const token = () => localStorage.getItem("cassiesSpaToken");

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  const money = value => "KSh " + Number(value || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function loadCart() {
    try {
      const value = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    renderCartCount();
  }

  async function api(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `Request failed (${response.status})`);
    return data;
  }

  function renderShell() {
    const page = $("page-shop");
    if (!page || page.dataset.shopReady === "true") return;
    page.dataset.shopReady = "true";

    page.innerHTML = `
      <div class="customer-shop">
        <div class="customer-shop-heading">
          <div>
            <h2>Beauty Shop</h2>
            <p>Explore beauty products and place your order.</p>
          </div>
          <div class="shop-cart-count" id="customerCartCount">Cart: 0</div>
        </div>

        <div class="customer-shop-tabs">
          <button type="button" data-shop-tab="shop" class="active">Shop</button>
          <button type="button" data-shop-tab="cart">My Cart</button>
          <button type="button" data-shop-tab="orders">My Orders</button>
        </div>

        <section id="customerShopProducts">
          <div class="customer-shop-tools">
            <input id="customerShopSearch" type="search" placeholder="Search products..." />
            <select id="customerShopCategory">
              <option value="">All categories</option>
              <option>Hair</option><option>Wigs</option>
              <option>Skincare</option><option>Cosmetics</option>
              <option>Accessories</option><option>Other</option>
            </select>
          </div>
          <div id="customerProductGrid" class="customer-product-grid">Loading products...</div>
        </section>

        <section id="customerShopCart" hidden>
          <h3>Your shopping cart</h3>
          <div id="customerCartItems"></div>

          <div class="customer-checkout">
            <h3>How would you like to receive your order?</h3>

            <label for="customerFulfillment">
              Fulfilment method
            </label>
            <select id="customerFulfillment">
              <option value="delivery">Home delivery (FREE)</option>
              <option value="collection">Collect at Cassie's Spa</option>
            </select>

            <div id="customerDeliveryFields">
              <h4>Delivery address</h4>

              <label for="customerDeliveryCounty">County *</label>
              <input id="customerDeliveryCounty"
                type="text" maxlength="100"
                placeholder="Enter your county">

              <label for="customerDeliveryTown">Town *</label>
              <input id="customerDeliveryTown"
                type="text" maxlength="100"
                placeholder="Enter your town">

              <label for="customerDeliveryArea">Area / Estate *</label>
              <input id="customerDeliveryArea"
                type="text" maxlength="150"
                placeholder="Enter your area or estate">

              <label for="customerDeliveryBuilding">Building / House</label>
              <input id="customerDeliveryBuilding"
                type="text" maxlength="150"
                placeholder="Building, house or landmark">

              <label for="customerDeliveryInstructions">
                Additional directions
              </label>
              <input id="customerDeliveryInstructions"
                type="text" maxlength="500"
                placeholder="Optional directions for the delivery">

              <p class="customer-shop-muted">
                Home delivery is free. Delivery charge: KSh 0.00.
              </p>
            </div>

            <div class="customer-payment-details">
            <h4>M-Pesa payment</h4>
            <label for="customerPaymentPhone">Safaricom phone number *</label>
            <input id="customerPaymentPhone" type="tel"
              maxlength="16" autocomplete="tel"
              placeholder="07XXXXXXXX or 2547XXXXXXXX" required>
            <p class="customer-shop-muted">
              An M-Pesa payment prompt will be sent after you place your order.
            </p>
          </div>

          <div id="customerCollectionInfo" hidden>
              <h4>Spa collection</h4>
              <p>
                Your order will be prepared for collection at Cassie's Spa.
                You will receive an order notification.
              </p>
            </div>
          </div>
          <div class="customer-cart-footer">
            <strong id="customerCartTotal">Total: 0.00</strong>
            <button type="button" id="customerPlaceOrder">Place order</button>
          </div>
          <p id="customerCartMessage" class="customer-shop-message" role="status"></p>
        </section>

        <section id="customerShopOrders" hidden>
          <div class="customer-orders-heading">
            <h3>My Orders</h3>
            <button type="button" id="customerRefreshOrders">Refresh</button>
          </div>
          <div id="customerOrderList">Your orders will appear here.</div>
        </section>
      </div>`;

    const style = document.createElement("style");
    style.textContent = `
      .customer-shop{max-width:1150px;margin:auto;padding:8px 0 35px}
      .customer-shop-heading,.customer-orders-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .customer-shop-heading h2{margin:0 0 5px}.customer-shop-heading p{margin:0;opacity:.7}
      .shop-cart-count{padding:10px 14px;border-radius:20px;background:#172554;color:white;font-weight:700}
      .customer-shop-tabs{display:flex;gap:8px;margin:22px 0;flex-wrap:wrap}
      .customer-shop-tabs button,.customer-orders-heading button{border:0;border-radius:9px;padding:10px 15px;cursor:pointer;background:#e5e7eb;color:#111827}
      .customer-shop-tabs button.active{background:#172554;color:white}
      .customer-shop-tools{display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap}
      .customer-shop-tools input{flex:1;min-width:180px}
      .customer-shop input,.customer-shop select{box-sizing:border-box;padding:11px;border:1px solid #d1d5db;border-radius:8px;background:transparent;color:inherit}
      .customer-product-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}
      .customer-product-card{overflow:hidden;border:1px solid var(--border-color,#e5e7eb);border-radius:13px;background:var(--card-bg,#fff)}
      .customer-product-card img{width:100%;height:170px;object-fit:cover;background:#f3f4f6}
      .customer-product-info{padding:14px}
      .customer-product-info h3{font-size:16px;margin:0 0 7px}
      .customer-product-info p{font-size:13px;opacity:.7;min-height:34px}
      .customer-product-price{font-weight:800;margin:10px 0}
      .customer-product-info button,.customer-cart-footer button{width:100%;border:0;border-radius:8px;padding:11px;background:#172554;color:white;font-weight:700;cursor:pointer}
      .customer-product-info button:disabled{opacity:.5;cursor:not-allowed}
      .customer-shop section h3{margin-top:8px}
      .customer-cart-row,.customer-order-card{padding:14px;margin:10px 0;border:1px solid var(--border-color,#e5e7eb);border-radius:11px;background:var(--card-bg,#fff)}
      .customer-cart-row{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center}
      .customer-cart-row button{border:0;border-radius:7px;padding:7px 10px;cursor:pointer}
      .customer-cart-footer{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-top:18px;flex-wrap:wrap}
      .customer-cart-footer button{width:auto;min-width:150px}
      .customer-checkout{margin-top:22px;padding:16px;border:1px solid var(--border-color,#e5e7eb);border-radius:12px;background:var(--card-bg,#fff)}
      .customer-checkout h3,.customer-checkout h4{margin:8px 0 14px}
      .customer-checkout label{display:block;margin:12px 0 6px;font-weight:600;font-size:13px}
      .customer-checkout input,.customer-checkout select{display:block;width:100%;max-width:600px;min-height:42px}
      .customer-checkout p{font-size:13px}
      .customer-shop-message{font-size:13px;min-height:20px}
      .customer-order-card h4{margin:0 0 8px}
      .customer-order-card p{margin:5px 0;font-size:13px}
      .customer-shop-muted{opacity:.65;font-size:13px}
      @media(max-width:520px){.customer-product-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.customer-product-card img{height:125px}.customer-product-info{padding:10px}.customer-cart-row{grid-template-columns:1fr auto}.customer-cart-row .cart-line-total{grid-column:1/-1}}
    `;
    document.head.appendChild(style);
  }

  function renderCartCount() {
    const count = cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const el = $("customerCartCount");
    if (el) el.textContent = `Cart: ${count}`;
  }

  function renderProducts() {
    const grid = $("customerProductGrid");
    if (!grid) return;

    const search = ($("customerShopSearch")?.value || "").trim().toLowerCase();
    const category = $("customerShopCategory")?.value || "";

    const filtered = products.filter(p =>
      (!category || p.category === category) &&
      `${p.name} ${p.description || ""} ${p.category || ""}`.toLowerCase().includes(search)
    );

    if (!filtered.length) {
      grid.innerHTML = '<p class="customer-shop-muted">No products found in this category.</p>';
      return;
    }

    grid.innerHTML = filtered.map(p => {
      const gallery = Array.isArray(p.images) ? p.images : [];

      const imageUrl =
        gallery.find(image =>
          image &&
          typeof image.url === "string" &&
          /^https:\/\//i.test(image.url)
        )?.url ||
        (typeof p.imageUrl === "string" &&
         /^https:\/\//i.test(p.imageUrl)
          ? p.imageUrl
          : "");

      const image = imageUrl
        ? `<img src="${escapeHTML(imageUrl)}" alt="${escapeHTML(p.name)}" loading="lazy">`
        : `<div style="height:170px;display:grid;place-items:center;background:#f3f4f6;color:#6b7280">No product image</div>`;

      return `
        <article class="customer-product-card">
          ${image}
          <div class="customer-product-info">
            <h3>${escapeHTML(p.name)}</h3>
            <span class="customer-shop-muted">${escapeHTML(p.category)}</span>
            <p>${escapeHTML(p.description || "Available at Cassie's Spa.")}</p>
            <div class="customer-product-price">${money(p.price)}</div>
            <button type="button" data-add-cart="${escapeHTML(p._id)}" ${Number(p.stock) < 1 ? "disabled" : ""}>
              ${Number(p.stock) < 1 ? "Out of stock" : "Add to cart"}
            </button>
          </div>
        </article>`;
    }).join("");
  }

  async function loadProducts() {
    const grid = $("customerProductGrid");
    grid.textContent = "Loading products...";
    try {
      const data = await api("/products");
      products = Array.isArray(data) ? data : data.products || [];
      renderProducts();
    } catch (error) {
      grid.textContent = error.message;
    }
  }

  function addToCart(id) {
    const product = products.find(p => p._id === id);
    if (!product) return;

    const existing = cart.find(item => item.productId === id);
    if (existing) {
      if (existing.quantity >= Number(product.stock)) {
        alert("You have reached the available stock quantity.");
        return;
      }
      existing.quantity += 1;
    } else {
      cart.push({ productId: id, quantity: 1 });
    }

    saveCart();
    renderCart();
  }

  function renderCart() {
    const container = $("customerCartItems");
    if (!container) return;

    cart = cart.filter(item => products.some(p => p._id === item.productId));
    saveCart();

    if (!cart.length) {
      container.innerHTML = '<p class="customer-shop-muted">Your cart is empty. Add products from the shop.</p>';
      $("customerCartTotal").textContent = "Total: 0.00";
      return;
    }

    let total = 0;
    container.innerHTML = cart.map(item => {
      const product = products.find(p => p._id === item.productId);
      if (!product) return "";
      const line = Number(product.price) * Number(item.quantity);
      total += line;

      return `
        <div class="customer-cart-row">
          <div><strong>${escapeHTML(product.name)}</strong><br><span class="customer-shop-muted">${money(product.price)} each</span></div>
          <div>
            <button type="button" data-cart-minus="${escapeHTML(item.productId)}">−</button>
            <strong>${item.quantity}</strong>
            <button type="button" data-cart-plus="${escapeHTML(item.productId)}">+</button>
          </div>
          <div class="cart-line-total">
            <strong>${money(line)}</strong>
            <button type="button" data-cart-remove="${escapeHTML(item.productId)}">Remove</button>
          </div>
        </div>`;
    }).join("");

    $("customerCartTotal").textContent = `Total: ${money(total)}`;
  }

  function changeQuantity(id, amount) {
    const item = cart.find(p => p.productId === id);
    const product = products.find(p => p._id === id);
    if (!item || !product) return;

    const next = item.quantity + amount;
    if (next < 1) {
      cart = cart.filter(p => p.productId !== id);
    } else if (next <= Number(product.stock)) {
      item.quantity = next;
    } else {
      alert("That quantity exceeds the available stock.");
    }

    saveCart();
    renderCart();
  }

  function showTab(tab) {
    currentTab = tab;
    $("customerShopProducts").hidden = tab !== "shop";
    $("customerShopCart").hidden = tab !== "cart";
    $("customerShopOrders").hidden = tab !== "orders";

    document.querySelectorAll("[data-shop-tab]").forEach(button => {
      button.classList.toggle("active", button.dataset.shopTab === tab);
    });

    if (tab === "cart") renderCart();
    if (tab === "orders") loadOrders();
  }

  function toggleDeliveryFields() {
    const method = $("customerFulfillment")?.value || "delivery";
    const delivery = $("customerDeliveryFields");
    const collection = $("customerCollectionInfo");

    if (delivery) delivery.hidden = method !== "delivery";
    if (collection) collection.hidden = method !== "collection";
  }

  async function placeOrder() {
    const button = $("customerPlaceOrder");
    const message = $("customerCartMessage");

    if (!cart.length) {
      message.textContent = "Your cart is empty.";
      return;
    }

    const phone = $("customerPaymentPhone")?.value.trim() || "";
    if (!phone) {
      message.textContent = "Enter the M-Pesa phone number for payment.";
      $("customerPaymentPhone")?.focus();
      return;
    }

    const fulfillmentMethod = $("customerFulfillment").value;
    let deliveryAddress = null;

    if (fulfillmentMethod === "delivery") {
      deliveryAddress = {
        county: $("customerDeliveryCounty").value.trim(),
        town: $("customerDeliveryTown").value.trim(),
        area: $("customerDeliveryArea").value.trim(),
        building: $("customerDeliveryBuilding").value.trim(),
        instructions: $("customerDeliveryInstructions").value.trim()
      };

      if (!deliveryAddress.county ||
          !deliveryAddress.town ||
          !deliveryAddress.area) {
        message.textContent = "Enter your county, town and area before ordering.";
        return;
      }
    }

    button.disabled = true;
    button.textContent = "Creating order...";
    message.textContent = "";

    try {
      const data = await api("/customer/orders", {
        method: "POST",
        body: JSON.stringify({
          items: cart.map(item => ({
            productId: item.productId,
            quantity: item.quantity
          })),
          fulfillmentMethod,
          deliveryAddress
        })
      });

      const orderId = data.order && data.order._id;
      if (!orderId) {
        throw new Error("The order response did not contain an order ID.");
      }

      cart = [];
      saveCart();
      renderCart();

      button.textContent = "Requesting M-Pesa prompt...";

      try {
        const payment = await api(
          "/customer/orders/" + encodeURIComponent(orderId) + "/pay",
          {
            method: "POST",
            body: JSON.stringify({ phone })
          }
        );

        message.textContent =
          payment.message || "Order created. Check your phone for the M-Pesa prompt.";
      } catch (paymentError) {
        message.textContent =
          "Your order was created, but payment could not start: " +
          paymentError.message +
          " You can retry payment from My Orders.";
      }

      await loadProducts();
      await loadOrders();
      showTab("orders");

    } catch (error) {
      message.textContent = error.message || "Could not place your order.";
    } finally {
      button.disabled = false;
      button.textContent = "Place order and pay";
    }
  }

  async function checkPayment(orderId, button) {
    if (button) {
      button.disabled = true;
      button.textContent = "Checking...";
    }

    try {
      const result = await api(
        "/customer/orders/" + encodeURIComponent(orderId) + "/check-payment",
        { method: "POST", body: JSON.stringify({}) }
      );

      alert(result.message || "Payment status updated.");
      await loadOrders();
    } catch (error) {
      alert(error.message || "Could not check payment status.");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Check payment status";
      }
    }
  }

  async function payOrder(orderId) {
    const phoneInput = document.getElementById("paymentPhone-" + orderId);
    const phone = phoneInput ? phoneInput.value.trim() : "";

    if (!phone) {
      alert("Enter the M-Pesa phone number to receive the payment prompt.");
      return;
    }

    try {
      const result = await api("/customer/orders/" + encodeURIComponent(orderId) + "/pay", {
        method: "POST",
        body: JSON.stringify({ phone })
      });

      alert(result.message || "M-Pesa payment request sent.");
      await loadOrders();
    } catch (error) {
      alert(error.message || "Could not initiate payment.");
    }
  }

  async function loadOrders() {
    const panel = $("customerOrderList");
    if (!panel) return;

    panel.textContent = "Loading your orders...";
    try {
      const data = await api("/customer/orders");
      const orders = Array.isArray(data) ? data : data.orders || [];

      if (!orders.length) {
        panel.innerHTML = '<p class="customer-shop-muted">You have not placed any orders yet.</p>';
        return;
      }

      panel.innerHTML = orders.map(order => `
        <article class="customer-order-card">
          <h4>Order ${escapeHTML(String(order._id || "").slice(-8))}</h4>
          <p><strong>Status:</strong> ${escapeHTML(order.status || "pending")}</p>
          <p><strong>Payment:</strong> ${escapeHTML(order.paymentStatus || "pending")}</p>
          ${order.paymentStatus === "pending" && order.paymentCheckoutRequestId ? `
            <button type="button" data-check-payment="${escapeHTML(order._id)}">
              Check payment status
            </button>
          ` : ""}
          ${order.paymentStatus !== "paid" && order.status !== "cancelled" ? `
            <div class="customer-mpesa-payment">
              <label for="paymentPhone-${escapeHTML(order._id)}">M-Pesa phone number</label>
              <input id="paymentPhone-${escapeHTML(order._id)}" type="tel"
                value="${escapeHTML(order.customerPhone || "")}"
                placeholder="07XXXXXXXX">
              <button type="button" data-pay-order="${escapeHTML(order._id)}">
                Pay with M-Pesa
              </button>
            </div>
          ` : ""}
          ${order.mpesaReceiptNumber ? `
            <p><strong>M-Pesa receipt:</strong> ${escapeHTML(order.mpesaReceiptNumber)}</p>
          ` : ""}
          <p><strong>Fulfilment:</strong> ${escapeHTML(order.fulfillmentMethod === "collection" ? "Spa collection" : "Home delivery")}</p>
          ${order.fulfillmentMethod !== "collection" && order.deliveryAddress ? `
            <p><strong>Delivery address:</strong> ${escapeHTML([
              order.deliveryAddress.county,
              order.deliveryAddress.town,
              order.deliveryAddress.area,
              order.deliveryAddress.building
            ].filter(Boolean).join(", "))}</p>
          ` : ""}
          <p><strong>Delivery charge:</strong> KSh 0.00</p>
          <p><strong>Total:</strong> ${money(order.total)}</p>
          <p><strong>Date:</strong> ${order.createdAt ? escapeHTML(new Date(order.createdAt).toLocaleString()) : "Recently placed"}</p>
          <p>${(order.items || []).map(item => `${escapeHTML(item.name)} × ${Number(item.quantity)}`).join("<br>")}</p>
        </article>`).join("");
    } catch (error) {
      panel.textContent = error.message;
    }
  }

  function bind() {
    document.addEventListener("click", event => {
      const tab = event.target.closest("[data-shop-tab]");
      if (tab) showTab(tab.dataset.shopTab);

      const add = event.target.closest("[data-add-cart]");
      if (add) addToCart(add.dataset.addCart);

      const minus = event.target.closest("[data-cart-minus]");
      if (minus) changeQuantity(minus.dataset.cartMinus, -1);

      const plus = event.target.closest("[data-cart-plus]");
      if (plus) changeQuantity(plus.dataset.cartPlus, 1);

      const remove = event.target.closest("[data-cart-remove]");
      if (remove) {
        cart = cart.filter(item => item.productId !== remove.dataset.cartRemove);
        saveCart();
        renderCart();
      }

      const checkButton = event.target.closest("[data-check-payment]");
      if (checkButton) {
        checkPayment(checkButton.dataset.checkPayment, checkButton);
      }

      const payButton = event.target.closest("[data-pay-order]");
      if (payButton) payOrder(payButton.dataset.payOrder);

      if (event.target.closest("#customerPlaceOrder")) placeOrder();
      if (event.target.closest("#customerRefreshOrders")) loadOrders();
    });

    document.addEventListener("input", event => {
      if (event.target.id === "customerShopSearch") renderProducts();
    });

    document.addEventListener("change", event => {
      if (event.target.id === "customerShopCategory") renderProducts();
    });
  }

  function init() {
    if (!$("page-shop")) {
      console.error("Cassie's Spa: #page-shop was not found.");
      return;
    }
    renderShell();
    bind();
    renderCartCount();
    loadProducts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
