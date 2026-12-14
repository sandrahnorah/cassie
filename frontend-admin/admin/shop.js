(() => {
  "use strict";

  const API = window.CASSIE_API_URL;
  const token = () => localStorage.getItem("cassiesSpaToken");

  const headers = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token()}`
  });

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  const money = value => "KSh " + Number(value || 0).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  async function request(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: { ...headers(), ...(options.headers || {}) }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || `Request failed (${response.status})`);
    }

    return data;
  }

  function message(container, text, error = false) {
    const el = container.querySelector(".shop-message");
    if (!el) return;
    el.textContent = text;
    el.style.color = error ? "#dc2626" : "#15803d";
  }

  function setupPages() {
    const productsPage = document.getElementById("page-products");
    if (!productsPage || document.getElementById("page-orders")) return;

    productsPage.innerHTML = `
      <div class="shop-wrap">
        <div class="shop-heading">
          <div>
            <h2>Products & Inventory</h2>
            <p>Manage the products available in your beauty shop.</p>
          </div>
          <button class="shop-primary" id="shopNewProduct">+ Add product</button>
        </div>

        <div class="shop-stats" id="shopStats"></div>

        <div class="shop-panel">
          <div class="shop-toolbar">
            <input id="shopSearch" placeholder="Search products..." />
            <select id="shopCategory">
              <option value="">All categories</option>
              <option>Hair</option><option>Wigs</option>
              <option>Skincare</option><option>Cosmetics</option>
              <option>Accessories</option><option>Other</option>
            </select>
          </div>
          <div id="shopProductList">Loading products...</div>
        </div>

        <div class="shop-panel" id="shopProductEditor" hidden>
          <h3 id="shopEditorTitle">Add product</h3>
          <form id="shopProductForm">
            <input type="hidden" id="shopProductId" />
            <div class="shop-form-grid">
              <label>Product name
                <input id="shopName" maxlength="120" required />
              </label>
              <label>Category
                <select id="shopProductCategory" required>
                  <option value="">Select category</option>
                  <option>Hair</option><option>Wigs</option>
                  <option>Skincare</option><option>Cosmetics</option>
                  <option>Accessories</option><option>Other</option>
                </select>
              </label>
              <label>Price (KSh)
                <input id="shopPrice" type="number" min="0" step="0.01" required />
              </label>
              <label>Stock quantity
                <input id="shopStock" type="number" min="0" step="1" required />
              </label>
              <label class="shop-wide">Image URL (HTTPS)
                <input id="shopImage" type="url" placeholder="https://..." />
              </label>
              <label class="shop-wide">Product video (MP4, WebM or MOV, max 100 MB)
                <input id="shopVideo" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v" />
                <span class="shop-muted" id="shopVideoStatus">Choose a video to upload it to Cloudinary.</span>
              </label>
              <label class="shop-wide">Description
                <textarea id="shopDescription" maxlength="2000" rows="3"></textarea>
              </label>
              <label class="shop-check">
                <input id="shopActive" type="checkbox" checked /> Active in customer shop
              </label>
            </div>
            <div class="shop-actions">
              <button class="shop-primary" type="submit">Save product</button>
              <button class="shop-secondary" type="button" id="shopCancelEdit">Cancel</button>
            </div>
            <p class="shop-message" role="status"></p>
          </form>
        </div>
      </div>`;

    const ordersPage = document.createElement("section");
    ordersPage.className = "page";
    ordersPage.id = "page-orders";
    ordersPage.innerHTML = `
      <div class="shop-wrap">
        <div class="shop-heading">
          <div>
            <h2>Customer Orders</h2>
            <p>Review purchases and update fulfilment status.</p>
          </div>
          <button class="shop-secondary" id="shopRefreshOrders">Refresh</button>
        </div>
        <div class="shop-panel" id="shopOrdersList">Loading orders...</div>
      </div>`;

    productsPage.parentElement.insertBefore(ordersPage, productsPage.nextSibling);

    const productLink = document.querySelector('[data-page="products"]');
    if (productLink) {
      const orderLink = productLink.cloneNode(true);
      orderLink.dataset.page = "orders";
      orderLink.href = "#orders";
      orderLink.removeAttribute("id");
      orderLink.textContent = "Orders";
      productLink.parentElement.appendChild(orderLink);
    }

    const style = document.createElement("style");
    style.textContent = `
      .shop-wrap{max-width:1200px;margin:auto;padding:8px 0 30px}
      .shop-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px;flex-wrap:wrap}
      .shop-heading h2{margin:0 0 6px}.shop-heading p{margin:0;opacity:.7}
      .shop-primary,.shop-secondary,.shop-status-btn{border:0;border-radius:9px;padding:11px 16px;cursor:pointer;font-weight:700}
      .shop-primary{background:#172554;color:white}.shop-secondary{background:#e5e7eb;color:#111827}
      .shop-panel{background:var(--card-bg,#fff);border:1px solid var(--border-color,#e5e7eb);border-radius:14px;padding:18px;margin-bottom:18px;overflow-x:auto}
      .shop-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:18px}
      .shop-stat{padding:16px;border-radius:12px;background:var(--card-bg,#fff);border:1px solid var(--border-color,#e5e7eb)}
      .shop-stat strong{display:block;font-size:24px;margin-top:5px}
      .shop-toolbar{display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap}
      .shop-toolbar input{flex:1;min-width:180px}
      .shop-wrap input,.shop-wrap select,.shop-wrap textarea{box-sizing:border-box;width:100%;padding:11px;border:1px solid #d1d5db;border-radius:8px;background:transparent;color:inherit}
      .shop-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .shop-form-grid label{display:flex;flex-direction:column;gap:7px;font-size:13px;font-weight:600}
      .shop-form-grid .shop-wide{grid-column:1/-1}
      .shop-form-grid .shop-check{flex-direction:row;align-items:center}
      .shop-form-grid .shop-check input{width:auto}
      .shop-actions{display:flex;gap:10px;margin-top:16px}
      .shop-table{width:100%;border-collapse:collapse;min-width:650px}
      .shop-table th,.shop-table td{text-align:left;padding:12px;border-bottom:1px solid var(--border-color,#e5e7eb);vertical-align:middle}
      .shop-table th{font-size:12px;opacity:.7}
      .shop-table button{margin:2px}
      .shop-muted{opacity:.65;font-size:13px}
      .shop-tag{display:inline-block;padding:4px 8px;border-radius:20px;background:#e5e7eb;color:#111827;font-size:12px}
      .shop-message{min-height:20px;font-size:13px}
      @media(max-width:650px){.shop-stats{grid-template-columns:1fr}.shop-form-grid{grid-template-columns:1fr}.shop-form-grid .shop-wide{grid-column:auto}.shop-panel{padding:12px}}
    `;
    document.head.appendChild(style);
  }

  let products = [];

  function resetForm() {
    const form = document.getElementById("shopProductForm");
    if (!form) return;
    form.reset();
    document.getElementById("shopProductId").value = "";
    document.getElementById("shopActive").checked = true;
    document.getElementById("shopEditorTitle").textContent = "Add product";
    document.getElementById("shopProductEditor").hidden = true;
  }

  function editProduct(product) {
    document.getElementById("shopProductId").value = product._id;
    document.getElementById("shopName").value = product.name || "";
    document.getElementById("shopProductCategory").value = product.category || "";
    document.getElementById("shopPrice").value = product.price ?? "";
    document.getElementById("shopStock").value = product.stock ?? 0;
    document.getElementById("shopImage").value = product.imageUrl || "";
    document.getElementById("shopDescription").value = product.description || "";
    document.getElementById("shopActive").checked = product.active !== false;
    document.getElementById("shopEditorTitle").textContent = "Edit product";
    document.getElementById("shopProductEditor").hidden = false;
    document.getElementById("shopProductEditor").scrollIntoView({ behavior: "smooth" });
  }

  function renderProducts() {
    const search = (document.getElementById("shopSearch")?.value || "").toLowerCase();
    const category = document.getElementById("shopCategory")?.value || "";
    const filtered = products.filter(p =>
      (!category || p.category === category) &&
      `${p.name} ${p.description || ""}`.toLowerCase().includes(search)
    );

    const active = products.filter(p => p.active).length;
    const stock = products.reduce((sum, p) => sum + Number(p.stock || 0), 0);

    document.getElementById("shopStats").innerHTML = `
      <div class="shop-stat">Total products<strong>${products.length}</strong></div>
      <div class="shop-stat">Active products<strong>${active}</strong></div>
      <div class="shop-stat">Units in stock<strong>${stock}</strong></div>`;

    const list = document.getElementById("shopProductList");
    if (!filtered.length) {
      list.innerHTML = '<p class="shop-muted">No products found. Add your first product above.</p>';
      return;
    }

    list.innerHTML = `
      <table class="shop-table">
        <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${filtered.map(p => `
          <tr>
            <td><strong>${escapeHTML(p.name)}</strong><br><span class="shop-muted">${escapeHTML(p.description || "")}</span></td>
            <td>${escapeHTML(p.category)}</td>
            <td>${money(p.price)}</td>
            <td>${Number(p.stock || 0)}</td>
            <td><span class="shop-tag">${p.active ? "Active" : "Inactive"}</span></td>
            <td>
              <button class="shop-secondary" data-edit="${escapeHTML(p._id)}">Edit</button>
              <button class="shop-secondary" data-toggle="${escapeHTML(p._id)}">${p.active ? "Deactivate" : "Activate"}</button>
            </td>
          </tr>`).join("")}</tbody>
      </table>`;
  }

  async function loadProducts() {
    const list = document.getElementById("shopProductList");
    list.textContent = "Loading products...";
    try {
      const data = await request("/owner/products");
      products = Array.isArray(data) ? data : data.products || [];
      renderProducts();
    } catch (error) {
      list.textContent = error.message;
    }
  }


  async function uploadProductVideo(productId, file) {
    const formData = new FormData();
    formData.append("video", file);

    const response = await fetch(
      API + "/owner/products/" + encodeURIComponent(productId) + "/video",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + token() },
        body: formData
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.message || "Video upload failed (" + response.status + ").");
    }
    return data;
  }

  async function saveProduct(event) {
    event.preventDefault();

    const id = document.getElementById("shopProductId").value;
    const videoFile = document.getElementById("shopVideo").files[0] || null;

    const payload = {
      name: document.getElementById("shopName").value.trim(),
      category: document.getElementById("shopProductCategory").value,
      price: Number(document.getElementById("shopPrice").value),
      stock: Number(document.getElementById("shopStock").value),
      imageUrl: document.getElementById("shopImage").value.trim(),
      description: document.getElementById("shopDescription").value.trim(),
      active: document.getElementById("shopActive").checked
    };

    const editor = document.getElementById("shopProductEditor");
    const videoStatus = document.getElementById("shopVideoStatus");
    const submitButton = document.querySelector('#shopProductForm button[type="submit"]');

    try {
      if (submitButton) submitButton.disabled = true;

      const saved = await request(
        id ? "/owner/products/" + encodeURIComponent(id) : "/owner/products",
        {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify(payload)
        }
      );

      const productId = saved.product?._id || id;
      if (!productId) {
        throw new Error("Product saved, but its ID was not returned. Refresh the product list.");
      }

      document.getElementById("shopProductId").value = productId;

      if (videoFile) {
        if (videoFile.size > 100 * 1024 * 1024) {
          throw new Error("Video exceeds 100 MB. Product details were saved; select a smaller video.");
        }

        if (videoStatus) videoStatus.textContent = "Uploading video to Cloudinary...";
        message(editor, "Product saved. Uploading video...");
        await uploadProductVideo(productId, videoFile);
      }

      message(editor, videoFile
        ? "Product and video saved successfully."
        : "Product saved successfully.");

      await loadProducts();
      resetForm();
    } catch (error) {
      message(editor, error.message, true);
      if (videoStatus && videoFile) {
        videoStatus.textContent = "Upload incomplete. Select the video again to retry.";
      }
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function toggleProduct(id) {
    const product = products.find(p => p._id === id);
    if (!product) return;
    try {
      await request(`/owner/products/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !product.active })
      });
      await loadProducts();
    } catch (error) {
      alert(error.message);
    }
  }

  async function loadOrders() {
    const panel = document.getElementById("shopOrdersList");
    panel.textContent = "Loading orders...";
    try {
      const data = await request("/owner/orders");
      const orders = Array.isArray(data) ? data : data.orders || [];

      if (!orders.length) {
        panel.innerHTML = '<p class="shop-muted">No customer orders yet.</p>';
        return;
      }

      panel.innerHTML = `
        <table class="shop-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th>Update</th></tr></thead>
          <tbody>${orders.map(order => `
            <tr>
              <td>${escapeHTML(String(order._id).slice(-8))}<br><span class="shop-muted">${order.createdAt ? new Date(order.createdAt).toLocaleDateString() : ""}</span></td>
              <td>${escapeHTML(order.customerName || "Customer")}<br>${escapeHTML(order.customerPhone || "")}<br><strong>${escapeHTML(order.fulfillmentMethod === "collection" ? "Spa collection" : "Home delivery")}</strong><br>${escapeHTML([order.deliveryAddress?.county, order.deliveryAddress?.town, order.deliveryAddress?.area, order.deliveryAddress?.building].filter(Boolean).join(", "))}</td>
              <td>${(order.items || []).map(item => `${escapeHTML(item.name)} × ${Number(item.quantity)}`).join("<br>")}</td>
              <td>${money(order.total)}</td>
              <td>${escapeHTML(order.paymentStatus || "pending")}</td>
              <td><span class="shop-tag">${escapeHTML(order.status)}</span></td>
              <td>
                <select data-order-status="${escapeHTML(order._id)}" ${["completed","cancelled"].includes(order.status) ? "disabled" : ""}>
                  ${["pending","processing","ready","completed","cancelled"].map(s => `<option value="${s}" ${order.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </td>
            </tr>`).join("")}</tbody>
        </table>`;
    } catch (error) {
      panel.textContent = error.message;
    }
  }

  async function updateOrder(id, status) {
    try {
      await request(`/owner/orders/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      await loadOrders();
    } catch (error) {
      alert(error.message);
      await loadOrders();
    }
  }

  function bind() {
    document.addEventListener("click", event => {
      if (event.target.closest('[data-page="products"]')) loadProducts();
      if (event.target.closest('[data-page="orders"]')) loadOrders();

      if (event.target.closest("#shopNewProduct")) {
        resetForm();
        document.getElementById("shopProductEditor").hidden = false;
        document.getElementById("shopProductEditor").scrollIntoView({ behavior: "smooth" });
      }

      if (event.target.closest("#shopCancelEdit")) resetForm();

      const edit = event.target.closest("[data-edit]");
      if (edit) {
        const product = products.find(p => p._id === edit.dataset.edit);
        if (product) editProduct(product);
      }

      const toggle = event.target.closest("[data-toggle]");
      if (toggle) toggleProduct(toggle.dataset.toggle);

      if (event.target.closest("#shopRefreshOrders")) loadOrders();
    });

    document.addEventListener("input", event => {
      if (event.target.id === "shopSearch") renderProducts();
    });

    document.addEventListener("change", event => {
      if (event.target.id === "shopCategory") renderProducts();
      if (event.target.matches("[data-order-status]")) {
        updateOrder(event.target.dataset.orderStatus, event.target.value);
      }
    });

    document.addEventListener("submit", event => {
      if (event.target.id === "shopProductForm") saveProduct(event);
    });
  }

  function init() {
    setupPages();
    bind();
    loadProducts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
