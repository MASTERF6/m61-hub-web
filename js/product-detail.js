import { supabase } from "./supabase.js";

const state = document.getElementById("detailState");
const panel = document.getElementById("detailPanel");
const accessArea = document.getElementById("accessArea");
const PRODUCT_FILES_BUCKET = "m61-product-files";


let productStockTimer = null;
let activeStockUrl = null;

function getRobloxAssetId(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (host !== "roblox.com" && !host.endsWith(".roblox.com")) return null;
    const match = url.pathname.match(/^\/catalog\/(\d+)(?:\/|$)/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function recordDetailStockChange(assetId, remaining, total, checkedAt) {
  const key = "m61hub_roblox_stock_" + assetId;
  let previous = null;
  try {
    previous = JSON.parse(localStorage.getItem(key) || "null");
  } catch {}
  const change = previous && Number.isFinite(Number(previous.remaining))
    ? remaining - Number(previous.remaining)
    : null;
  try {
    localStorage.setItem(key, JSON.stringify({ remaining, total, checkedAt }));
  } catch {}
  return change;
}

function detailStockChangeLabel(change) {
  if (change === null) return "Perbandingan dimulai dari pemeriksaan ini";
  if (change > 0) return "↑ Stok bertambah " + new Intl.NumberFormat("id-ID").format(change);
  if (change < 0) return "↓ Stok berkurang " + new Intl.NumberFormat("id-ID").format(Math.abs(change));
  return "→ Stok tetap";
}

async function refreshProductStock() {
  const value = document.getElementById("productStockValue");
  const note = document.getElementById("productStockNote");
  const button = document.getElementById("productStockRefresh");
  if (!activeStockUrl) return;
  const assetId = getRobloxAssetId(activeStockUrl);
  if (!assetId) {
    value.textContent = "Link item tidak dikenali";
    note.textContent = "Gunakan URL katalog Roblox dengan format roblox.com/catalog/ID.";
    return;
  }
  button.disabled = true;
  value.textContent = "Memeriksa stok...";
  note.textContent = "Mengambil data terbaru dari Roblox melalui server M61 Hub.";
  try {
    const { data, error } = await supabase.functions.invoke("roblox-stock", {
      body: { itemId: assetId }
    });
    if (error) throw error;
    if (!data || data.ok !== true) {
      throw new Error(data?.error || "Data stok tidak tersedia.");
    }
    if (data.remaining === null || data.total === null) {
      const panel = document.getElementById("productStockPanel");
      panel.classList.remove("in-stock", "low-stock", "sold-out", "off-sale");
      panel.classList.add("unavailable");
      value.textContent = "Data stok tidak tersedia";
      note.textContent = "Roblox tidak menyediakan jumlah stok untuk item ini.";
      return;
    }
    const number = new Intl.NumberFormat("id-ID");
    const remaining = Number(data.remaining);
    const total = Number(data.total);
    const checkedAt = data.checkedAt ? Date.parse(data.checkedAt) || Date.now() : Date.now();
    const change = recordDetailStockChange(assetId, remaining, total, checkedAt);
    const panel = document.getElementById("productStockPanel");
    panel.classList.remove("unavailable", "in-stock", "low-stock", "sold-out", "off-sale");
    let stockLabel = "STOK TERSEDIA";
    if (remaining <= 0) {
      stockLabel = "STOK HABIS";
      panel.classList.add("sold-out");
    } else if (data.isOffSale) {
      stockLabel = "OFF-SALE";
      panel.classList.add("off-sale");
    } else if (remaining <= Math.max(10, Math.ceil(total * 0.05))) {
      stockLabel = "STOK MENIPIS";
      panel.classList.add("low-stock");
    } else {
      panel.classList.add("in-stock");
    }
    value.textContent = number.format(remaining) + " / " + number.format(total);
    note.textContent = stockLabel + " · Quantity Left / Total Quantity · " +
      detailStockChangeLabel(change) + " · Diperbarui " +
      new Date(checkedAt).toLocaleTimeString("id-ID", {hour:"2-digit",minute:"2-digit"});
  } catch (error) {
    console.warn("Product stock check failed:", error);
    document.getElementById("productStockPanel").classList.add("unavailable");
    value.textContent = "Stok gagal dimuat";
    note.textContent = "Server pemantau stok belum aktif atau Roblox sedang membatasi permintaan. Coba lagi beberapa saat.";
  } finally {
    button.disabled = false;
  }
}

function formatCategory(value) {
  const labels = {
    utility: "Utility",
    gaming: "Gaming",
    development: "Development",
    ugc: "UGC",
    universal_game: "Universal Game",
    education: "Education",
    other: "Lainnya"
  };
  return labels[value] || "Lainnya";
}

function formatPrice(product) {
  if (product.access_type === "free") return "GRATIS";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(product.price_idr);
}

function showState(message) {
  state.hidden = false;
  state.textContent = message;
  panel.hidden = true;
}

async function loadRobloxStockHistory(assetId) {
  const wrap = document.getElementById("productStockHistory");
  const list = document.getElementById("productStockHistoryList");
  if (!wrap || !list || !assetId) return;
  wrap.hidden = false;
  list.textContent = "Memuat riwayat stok...";
  const { data, error } = await supabase.from("roblox_stock_history")
    .select("remaining_quantity,total_quantity,is_off_sale,checked_at")
    .eq("item_id", assetId).order("checked_at", { ascending: false }).limit(20);
  if (error) { list.textContent = "Riwayat belum tersedia. Pastikan migrasi Stock History sudah dijalankan."; return; }
  if (!data?.length) { list.textContent = "Belum ada riwayat. Data mulai tercatat setelah pemeriksaan stok berhasil."; return; }
  list.replaceChildren();
  for (const row of data) {
    const line = document.createElement("div");
    line.className = "stock-history-row";
    const quantity = document.createElement("strong");
    quantity.textContent = new Intl.NumberFormat("id-ID").format(row.remaining_quantity) + " / " +
      new Intl.NumberFormat("id-ID").format(row.total_quantity);
    const time = document.createElement("span");
    time.textContent = new Date(row.checked_at).toLocaleString("id-ID", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
    line.append(quantity, time);
    list.append(line);
  }
}

async function loadProductShowcaseGallery(productId,title){
 const section=document.getElementById("detailShowcaseGallery"),img=document.getElementById("detailShowcaseImage"),count=document.getElementById("detailShowcaseCount"),prev=document.getElementById("detailShowcasePrev"),next=document.getElementById("detailShowcaseNext");
 const {data,error}=await supabase.from("product_showcase_images").select("id,image_url,sort_order").eq("product_id",productId).order("sort_order").order("created_at");
 if(error||!data?.length){section.hidden=true;return;}let index=0;
 const show=n=>{index=(n+data.length)%data.length;img.src=data[index].image_url;img.alt="Foto showcase "+title;count.textContent=(index+1)+" / "+data.length;prev.disabled=next.disabled=data.length<2;};
 prev.onclick=()=>show(index-1);next.onclick=()=>show(index+1);
 let x=null;img.ontouchstart=e=>x=e.touches[0].clientX;img.ontouchend=e=>{if(x===null)return;const delta=e.changedTouches[0].clientX-x;if(Math.abs(delta)>35)show(index+(delta<0?1:-1));x=null;};show(0);section.hidden=false;
}

async function loadDetail() {
  const slug = new URLSearchParams(window.location.search).get("slug");
  if (!slug || slug.length > 120) {
    showState("Produk tidak ditemukan. Silakan kembali ke katalog.");
    return;
  }

  try {
    const { data: product, error } = await supabase
      .from("products")
      .select("id, slug, title, description, short_description, category, access_type, price_idr, cover_url, item_image_url, game_url, item_url, status")
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    if (error) throw error;
    if (!product) {
      showState("Produk tidak ditemukan atau belum dipublikasikan.");
      return;
    }

    // Keep a small device-local history of recently opened products.
    const recentKey = "m61hub_recently_viewed";
    let recentIds = [];
    try { recentIds = JSON.parse(localStorage.getItem(recentKey) || "[]"); } catch {}
    recentIds = [product.id, ...recentIds.filter(id => id !== product.id)].slice(0, 8);
    try { localStorage.setItem(recentKey, JSON.stringify(recentIds)); } catch {}

    document.title = product.title + " — M61 Hub";
    await loadProductShowcaseGallery(product.id,product.title);
    const detailCover = document.getElementById("detailCoverImage");
    const detailCoverWrap = document.getElementById("detailCover");
    const detailImageUrl = product.item_image_url || product.cover_url;
    if (detailImageUrl) {
      detailCover.src = detailImageUrl;
      detailCover.alt = "Foto item " + product.title;
      detailCoverWrap.classList.add("has-image");
    } else {
      detailCover.removeAttribute("src");
      detailCoverWrap.classList.remove("has-image");
    }
    document.getElementById("productCategory").textContent = formatCategory(product.category);
    document.getElementById("productAccess").textContent =
      product.access_type === "free" ? "Free product" : "Paid product";
    document.getElementById("productTitle").textContent = product.title;
    document.getElementById("productDescription").textContent =
      product.description || product.short_description || "Belum ada deskripsi.";
    const price = document.getElementById("productPrice");
    price.textContent = formatPrice(product);
    price.className = "price " + (product.access_type === "free" ? "free" : "premium");

    const externalLinks = document.getElementById("productExternalLinks");
    externalLinks.replaceChildren();
    const linkItems = [
      ["Link Game", product.game_url],
      ["Link Item", product.item_url]
    ].filter(([, url]) => url);
    for (const [label, url] of linkItems) {
      const link = document.createElement("a");
      link.className = "button";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label + " ↗";
      externalLinks.append(link);
    }
    externalLinks.hidden = linkItems.length === 0;

    const stockPanel = document.getElementById("productStockPanel");
    activeStockUrl = getRobloxAssetId(product.item_url) ? product.item_url : null;
    stockPanel.hidden = !activeStockUrl;
    if (productStockTimer) window.clearInterval(productStockTimer);
    if (activeStockUrl) {
      document.getElementById("productStockRefresh").onclick = refreshProductStock;
      await refreshProductStock();
      await loadRobloxStockHistory(getRobloxAssetId(activeStockUrl));
      productStockTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") refreshProductStock();
      }, 60000);
    }

    accessArea.replaceChildren();
    await renderFavoriteButton(product);

    if (product.access_type === "premium") {
      await loadPremiumAccess(product);
    } else {
      await loadFreeDelivery(product.id);
    }

    await loadProductFeedback(product);
    state.hidden = true;
    panel.hidden = false;
  } catch (error) {
    console.error("Product detail load failed:", error);
    showState("Detail produk gagal dimuat. Pastikan SQL katalog dan kebijakan database sudah dijalankan.");
  }
}

async function renderFavoriteButton(product) {
  const { data: authData } = await supabase.auth.getUser();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button";
  button.textContent = "♡ Simpan ke Wishlist";
  button.addEventListener("click", async () => {
    const user = authData?.user;
    if (!user) {
      window.location.href = "./login.html?redirect=" + encodeURIComponent("./product.html?slug=" + product.slug);
      return;
    }
    button.disabled = true;
    const { data: existing, error: findError } = await supabase
      .from("wishlist_items").select("id").eq("product_id", product.id).maybeSingle();
    if (findError) {
      button.textContent = "Wishlist belum siap";
      button.disabled = false;
      return;
    }
    if (existing) {
      const { error } = await supabase.from("wishlist_items").delete().eq("id", existing.id);
      button.textContent = error ? "Gagal menghapus" : "♡ Simpan ke Wishlist";
    } else {
      const { error } = await supabase.from("wishlist_items").insert({ product_id: product.id });
      button.textContent = error ? "Gagal menyimpan" : "♥ Tersimpan di Wishlist";
    }
    button.disabled = false;
  });
  accessArea.append(button);
}

async function loadPremiumAccess(product) {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: entitlement, error } = await supabase
      .from("product_entitlements")
      .select("id,expires_at")
      .eq("product_id", product.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    const entitlementActive = entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now());
    if (entitlementActive) {
      const notice = document.createElement("div");
      notice.className = "notice";
      notice.textContent = "Akses Paid aktif untuk akun " + user.email + ". Konten produk tersedia di bawah ini.";
      accessArea.append(notice);
      await loadFreeDelivery(product.id);
      return;
    }
  }

  const notice = document.createElement("div");
  notice.className = "notice";
  notice.textContent = "Pilih Tambah ke Keranjang atau Beli Sekarang. Periksa voucher dan konfirmasi terlebih dahulu. Pembayaran diverifikasi manual oleh admin.";

  const actions = document.createElement("div");
  actions.style.display = "flex";
  actions.style.flexWrap = "wrap";
  actions.style.gap = "10px";

  const addToCart = document.createElement("button");
  addToCart.type = "button";
  addToCart.className = "button";
  addToCart.textContent = "Tambah ke Keranjang";

  const buyNow = document.createElement("button");
  buyNow.type = "button";
  buyNow.className = "button";
  buyNow.textContent = "Beli Sekarang";

  const checkoutPanel = document.createElement("section");
  checkoutPanel.className = "notice";
  checkoutPanel.hidden = true;
  checkoutPanel.style.gap = "10px";

  const voucherLabel = document.createElement("label");
  voucherLabel.textContent = "Kode voucher (opsional)";
  voucherLabel.style.fontWeight = "700";
  const voucherInput = document.createElement("input");
  voucherInput.type = "text";
  voucherInput.maxLength = 40;
  voucherInput.placeholder = "Masukkan kode voucher";
  voucherInput.autocomplete = "off";
  voucherInput.style.cssText = "width:100%;min-height:42px;padding:10px 12px;border:1px solid #303b53;border-radius:9px;background:#090e19;color:#f4f6ff;font:inherit;text-transform:uppercase";

  const applyVoucher = document.createElement("button");
  applyVoucher.type = "button";
  applyVoucher.className = "button";
  applyVoucher.textContent = "Periksa Voucher";

  const voucherStatus = document.createElement("p");
  voucherStatus.className = "feedback-note";
  const priceSummary = document.createElement("p");
  priceSummary.className = "feedback-note";
  priceSummary.textContent = "Harga: " + new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(product.price_idr);

  const confirmLabel = document.createElement("label");
  confirmLabel.style.cssText = "display:flex;align-items:flex-start;gap:9px;color:#e3e8f7;font-size:13px;line-height:1.6";
  const confirmCheck = document.createElement("input");
  confirmCheck.type = "checkbox";
  confirmCheck.style.cssText = "margin-top:4px;flex:0 0 auto";
  const confirmText = document.createElement("span");
  confirmText.textContent = "Saya sudah memeriksa produk dan total harga, serta setuju untuk membuat pesanan ini.";
  confirmLabel.append(confirmCheck, confirmText);

  const createOrder = document.createElement("button");
  createOrder.type = "button";
  createOrder.className = "button";
  createOrder.textContent = "Konfirmasi & Buat Pesanan";
  createOrder.disabled = true;

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "button";
  cancel.textContent = "Batal";
  cancel.style.background = "#30394d";

  const feedback = document.createElement("p");
  feedback.className = "feedback-note";
  let appliedCoupon = "";
  let previewData = null;
  let orderCreated = false;

  const money = value => new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0
  }).format(Number(value) || 0);

  confirmCheck.addEventListener("change", () => {
    createOrder.disabled = !confirmCheck.checked || orderCreated;
  });

  voucherInput.addEventListener("input", () => {
    appliedCoupon = "";
    previewData = null;
    voucherStatus.textContent = "Voucher berubah. Periksa ulang sebelum checkout.";
    priceSummary.textContent = "Harga: " + money(product.price_idr);
  });

  applyVoucher.addEventListener("click", async () => {
    const code = voucherInput.value.trim().toUpperCase();
    if (!code) {
      appliedCoupon = "";
      previewData = null;
      voucherStatus.textContent = "Kosongkan kode untuk membeli tanpa voucher.";
      priceSummary.textContent = "Total: " + money(product.price_idr);
      return;
    }
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      feedback.textContent = "Silakan login terlebih dahulu.";
      return;
    }
    applyVoucher.disabled = true;
    voucherStatus.textContent = "Memeriksa voucher...";
    const { data, error } = await supabase.rpc("preview_cart_coupon", {
      p_product_ids: [product.id],
      p_coupon_code: code
    });
    applyVoucher.disabled = false;
    if (error) {
      appliedCoupon = "";
      previewData = null;
      voucherStatus.textContent = "Voucher tidak valid atau tidak dapat digunakan: " + error.message;
      priceSummary.textContent = "Total: " + money(product.price_idr);
      return;
    }
    appliedCoupon = code;
    previewData = data;
    voucherStatus.textContent = "Voucher valid: diskon " + money(data.discount_idr) + ".";
    priceSummary.textContent = "Harga awal: " + money(data.subtotal_idr) + " · Diskon: " + money(data.discount_idr) + " · Total: " + money(data.total_after_discount_idr);
  });

  addToCart.addEventListener("click", () => {
    const key = "m61hub_cart_v1";
    let ids = [];
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) ids = [...new Set(saved.filter(id => typeof id === "string"))];
    } catch {}
    if (ids.includes(product.id)) {
      feedback.textContent = "Produk ini sudah ada di keranjang.";
      return;
    }
    if (ids.length >= 20) {
      feedback.textContent = "Keranjang maksimal 20 produk.";
      return;
    }
    ids.push(product.id);
    localStorage.setItem(key, JSON.stringify(ids));
    feedback.textContent = "Produk berhasil ditambahkan ke keranjang.";
    if (!accessArea.querySelector('a[href="./cart.html"]')) {
      const cartLink = document.createElement("a");
      cartLink.className = "button";
      cartLink.href = "./cart.html";
      cartLink.textContent = "Lihat Keranjang";
      accessArea.append(cartLink);
    }
  });

  buyNow.addEventListener("click", async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      feedback.textContent = "Gagal memeriksa login: " + authError.message;
      return;
    }
    if (!authData?.user) {
      const redirect = "./product.html?slug=" + encodeURIComponent(product.slug);
      window.location.href = "./login.html?redirect=" + encodeURIComponent(redirect);
      return;
    }
    checkoutPanel.hidden = false;
    buyNow.disabled = true;
    confirmCheck.checked = false;
    createOrder.disabled = true;
    voucherInput.focus();
  });

  cancel.addEventListener("click", () => {
    checkoutPanel.hidden = true;
    buyNow.disabled = false;
    confirmCheck.checked = false;
    createOrder.disabled = true;
    feedback.textContent = "";
  });

  createOrder.addEventListener("click", async () => {
    if (!confirmCheck.checked || orderCreated) return;

    // Open a tab synchronously from the click so the browser does not block
    // the WhatsApp hand-off after the asynchronous order creation.
    const whatsappTab = window.open("about:blank", "_blank");
    createOrder.disabled = true;
    applyVoucher.disabled = true;
    cancel.disabled = true;
    feedback.textContent = "Membuat pesanan...";
    const { data, error } = await supabase.rpc("create_premium_cart_orders_with_coupon", {
      p_product_ids: [product.id],
      p_coupon_code: appliedCoupon || null
    });
    if (error) {
      if (whatsappTab) whatsappTab.close();
      feedback.textContent = "Pesanan gagal dibuat: " + error.message;
      createOrder.disabled = !confirmCheck.checked;
      applyVoucher.disabled = false;
      cancel.disabled = false;
      return;
    }

    orderCreated = true;
    const { data: currentAuth } = await supabase.auth.getUser();
    const message = [
      "Halo Admin M61 Hub, saya ingin konfirmasi pembayaran untuk pesanan.",
      "Email akun: " + (currentAuth?.user?.email || ""),
      "Produk: " + product.title,
      "Checkout Group ID: " + data.cart_group_id,
      "Order IDs: " + (data.order_ids || []).join(", "),
      "Subtotal: " + money(data.subtotal_idr),
      "Diskon voucher: " + money(data.discount_idr),
      "Kode voucher: " + (data.coupon_code || "Tidak ada"),
      "Total: " + money(data.total_idr),
      "Mohon arahan pembayaran. Terima kasih."
    ].join("\\n");
    const whatsappUrl = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
    if (whatsappTab) {
      whatsappTab.location.href = whatsappUrl;
    }

    checkoutPanel.replaceChildren();
    const success = document.createElement("p");
    success.textContent = "Pesanan berhasil dibuat. WhatsApp dibuka untuk konfirmasi pembayaran manual.";
    const orderInfo = document.createElement("p");
    orderInfo.className = "feedback-note";
    orderInfo.textContent = "ID checkout: " + data.cart_group_id + " · Total: " + money(data.total_idr);
    const libraryLink = document.createElement("a");
    libraryLink.className = "button";
    libraryLink.href = "./library.html";
    libraryLink.textContent = "Lihat status pesanan di My Library";
    if (!whatsappTab) {
      const whatsappLink = document.createElement("a");
      whatsappLink.className = "button";
      whatsappLink.href = whatsappUrl;
      whatsappLink.target = "_blank";
      whatsappLink.rel = "noopener noreferrer";
      whatsappLink.textContent = "Buka WhatsApp untuk konfirmasi";
      checkoutPanel.append(success, orderInfo, whatsappLink, libraryLink);
    } else {
      checkoutPanel.append(success, orderInfo, libraryLink);
    }
    addToCart.disabled = true;
    buyNow.textContent = "Pesanan Dibuat";
  });

  actions.append(addToCart, buyNow);
  checkoutPanel.append(voucherLabel, voucherInput, applyVoucher, voucherStatus, priceSummary, confirmLabel, createOrder, cancel);
  accessArea.append(notice, actions, checkoutPanel, feedback);
}

async function loadFreeDelivery(productId) {
  const section = document.createElement("section");
  section.className = "delivery";
  const heading = document.createElement("h2");
  heading.textContent = "Script / File Produk";
  section.append(heading);

  let hasAsset = false;
  let scriptText = "";

  const { data, error } = await supabase
    .from("product_deliveries")
    .select("content")
    .eq("product_id", productId)
    .maybeSingle();

  if (!error && data?.content) {
    scriptText = data.content;
    hasAsset = true;
  }

  const { data: files, error: filesError } = await supabase.storage
    .from(PRODUCT_FILES_BUCKET)
    .list(productId, { limit: 20 });

  if (!filesError && files?.length) {
    const packageFile = files.find(file => /^package\.(lua|zip)$/i.test(file.name));
    if (packageFile) {
      hasAsset = true;
      const path = productId + "/" + packageFile.name;
      const { data: signed, error: signedError } = await supabase.storage
        .from(PRODUCT_FILES_BUCKET)
        .createSignedUrl(path, 10 * 60, { download: packageFile.name });

      if (!signedError && signed?.signedUrl) {
        const download = document.createElement("a");
        download.className = "button";
        download.href = signed.signedUrl;
        download.target = "_blank";
        download.rel = "noopener noreferrer";
        download.textContent = "Unduh " + packageFile.name;
        section.append(download);
        const hint = document.createElement("p");
        hint.className = "description";
        hint.textContent = "Unduhan langsung. Tautan berlaku selama 10 menit.";
        section.append(hint);
      }

      if (/\.lua$/i.test(packageFile.name)) {
        const copyFile = document.createElement("button");
        copyFile.type = "button";
        copyFile.className = "button";
        copyFile.textContent = "Salin isi file Lua";
        copyFile.addEventListener("click", async () => {
          copyFile.disabled = true;
          copyFile.textContent = "Membaca file...";
          try {
            const { data: blob, error: blobError } = await supabase.storage
              .from(PRODUCT_FILES_BUCKET)
              .download(path);
            if (blobError) throw blobError;
            await navigator.clipboard.writeText(await blob.text());
            copyFile.textContent = "Berhasil disalin";
          } catch (copyError) {
            copyFile.textContent = "Gagal menyalin — gunakan Unduh";
            console.error("Lua copy failed:", copyError);
          } finally {
            copyFile.disabled = false;
            window.setTimeout(() => { copyFile.textContent = "Salin isi file Lua"; }, 2500);
          }
        });
        section.append(copyFile);
      }
    }
  }

  if (scriptText) {
    const details = document.createElement("details");
    details.style.marginTop = "14px";
    const summary = document.createElement("summary");
    summary.textContent = "Lihat script (opsional)";
    summary.style.cursor = "pointer";
    const code = document.createElement("pre");
    code.className = "code";
    code.textContent = scriptText;
    details.append(summary, code);
    section.append(details);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "button";
    copy.textContent = "Salin script";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(scriptText);
        copy.textContent = "Berhasil disalin";
      } catch {
        copy.textContent = "Gagal menyalin — pilih teks pada pratinjau";
      }
      window.setTimeout(() => { copy.textContent = "Salin script"; }, 2200);
    });
    section.append(copy);
  }

  if (!hasAsset) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = error
      ? "Konten produk belum dapat dimuat. Periksa kebijakan akses database."
      : "File atau script produk belum diunggah oleh admin.";
    section.append(notice);
  }

  accessArea.append(section);
}


function makeFeedbackNode(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function formatFeedbackDate(value) {
  return new Date(value).toLocaleDateString("id-ID", { dateStyle: "medium" });
}

async function loadProductFeedback(product) {
  const summary = document.getElementById("reviewsSummary");
  const reviewList = document.getElementById("reviewsList");
  const reviewFormArea = document.getElementById("reviewFormArea");
  const issueFormArea = document.getElementById("issueFormArea");
  reviewFormArea.replaceChildren();
  issueFormArea.replaceChildren();

  const { data: reviews, error: reviewError } = await supabase
    .from("product_reviews")
    .select("id,user_id,rating,comment,admin_reply,replied_at,created_at")
    .eq("product_id", product.id)
    .order("created_at", { ascending: false });

  if (reviewError) {
    summary.textContent = "Ulasan belum dapat dimuat. Pastikan migrasi feedback sudah dijalankan.";
  } else {
    const rows = reviews || [];
    const average = rows.length
      ? rows.reduce((total, review) => total + review.rating, 0) / rows.length
      : 0;
    summary.textContent = rows.length
      ? "★ " + average.toFixed(1) + " dari 5 · " + rows.length + " ulasan pembeli"
      : "Belum ada ulasan untuk produk ini.";
    reviewList.replaceChildren();
    for (const review of rows) {
      const card = makeFeedbackNode("article", "feedback-card");
      const stars = makeFeedbackNode("div", "stars", "★".repeat(review.rating) + "☆".repeat(5 - review.rating));
      const date = makeFeedbackNode("div", "feedback-note", "Pembeli terverifikasi · " + formatFeedbackDate(review.created_at));
      const comment = makeFeedbackNode("p", "description", review.comment || "Tanpa komentar.");
      card.append(stars, date, comment);
      if (review.admin_reply) {
        const reply = makeFeedbackNode("div", "feedback-reply");
        const replyTitle = makeFeedbackNode("strong", "", "Balasan M61 Hub");
        const replyText = makeFeedbackNode("div", "", review.admin_reply);
        reply.append(replyTitle, replyText);
        card.append(reply);
      }
      reviewList.append(card);
    }
  }

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user || null;
  if (!user) {
    const login = makeFeedbackNode("a", "button", "Login untuk memberi ulasan atau melaporkan bug");
    login.href = "./login.html";
    reviewFormArea.append(login);
    const issueLogin = makeFeedbackNode("a", "button", "Login untuk melaporkan masalah");
    issueLogin.href = "./login.html";
    issueFormArea.append(issueLogin);
    return;
  }

  const { data: entitlement, error: entitlementError } = await supabase
    .from("product_entitlements")
    .select("id,expires_at")
    .eq("product_id", product.id)
    .eq("user_id", user.id)
    .maybeSingle();

  const entitlementActive = entitlement &&
    (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now());

  const { data: approvedOrder, error: purchaseError } = await supabase
    .from("orders")
    .select("id")
    .eq("product_id", product.id)
    .eq("user_id", user.id)
    .eq("status", "approved")
    .limit(1)
    .maybeSingle();

  if (entitlementError || purchaseError) {
    reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Status akses belum dapat diverifikasi."));
  } else if (!entitlementActive || !approvedOrder) {
    reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Ulasan dan edit ulasan hanya tersedia selama akses produk Paid masih aktif."));
  } else {
    const { data: existingReview, error: ownReviewError } = await supabase
      .from("product_reviews")
      .select("id,rating,comment")
      .eq("product_id", product.id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (ownReviewError) {
      reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Formulir ulasan belum dapat dimuat."));
    } else {
      const form = makeFeedbackNode("form", "feedback-form");
      const ratingLabel = makeFeedbackNode("label", "", "Rating bintang");
      ratingLabel.htmlFor = "reviewRating";
      const rating = makeFeedbackNode("select");
      rating.id = "reviewRating";
      rating.required = true;
      for (let value = 5; value >= 1; value--) {
        const option = makeFeedbackNode("option", "", value + " bintang");
        option.value = String(value);
        rating.append(option);
      }
      const commentLabel = makeFeedbackNode("label", "", "Ulasan");
      commentLabel.htmlFor = "reviewComment";
      const comment = makeFeedbackNode("textarea");
      comment.id = "reviewComment";
      comment.maxLength = 1200;
      comment.minLength = 3;
      comment.placeholder = "Ceritakan pengalaman menggunakan produk ini...";
      comment.required = true;
      const submit = makeFeedbackNode("button", "button", existingReview ? "Simpan perubahan" : "Kirim ulasan");
      submit.type = "submit";
      const status = makeFeedbackNode("p", "feedback-note", existingReview ? "Kamu dapat memperbarui rating dan ulasan selama akses masih aktif." : "");
      if (existingReview) {
        rating.value = String(existingReview.rating);
        comment.value = existingReview.comment || "";
      }
      form.append(ratingLabel, rating, commentLabel, comment, submit, status);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (comment.value.trim().length < 3) {
          status.textContent = "Ulasan minimal 3 karakter.";
          return;
        }
        submit.disabled = true;
        status.textContent = existingReview ? "Menyimpan perubahan..." : "Mengirim ulasan...";
        let result;
        if (existingReview) {
          result = await supabase.rpc("update_own_product_review", {
            p_review_id: existingReview.id,
            p_rating: Number(rating.value),
            p_comment: comment.value.trim()
          });
        } else {
          result = await supabase.from("product_reviews").insert({
            product_id: product.id,
            rating: Number(rating.value),
            comment: comment.value.trim()
          });
        }
        if (result.error) {
          status.textContent = "Ulasan gagal disimpan: " + result.error.message;
          submit.disabled = false;
          return;
        }
        status.textContent = "Ulasan berhasil disimpan.";
        await loadProductFeedback(product);
      });
      reviewFormArea.append(form);
    }
  }

  const myReports = makeFeedbackNode("div", "");
  myReports.style.display = "grid";
  myReports.style.gap = "10px";
  myReports.style.marginTop = "14px";
  const myReportsTitle = makeFeedbackNode("h3", "", "Status laporan saya");
  myReportsTitle.style.fontSize = "14px";
  const myReportsMessage = makeFeedbackNode("p", "feedback-note", "Memuat status laporan...");
  myReports.append(myReportsTitle, myReportsMessage);
  issueFormArea.append(myReports);

  async function loadMyIssueReports() {
    const { data: reports, error } = await supabase
      .from("issue_reports")
      .select("id,title,status,admin_reply,created_at")
      .eq("product_id", product.id)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      myReportsMessage.textContent = "Status laporan belum dapat dimuat.";
      return;
    }
    myReports.replaceChildren(myReportsTitle);
    if (!reports?.length) {
      myReportsMessage.textContent = "Belum ada laporan untuk produk ini.";
      myReports.append(myReportsMessage);
      return;
    }
    for (const report of reports) {
      const card = makeFeedbackNode("article", "feedback-card");
      const title = makeFeedbackNode("strong", "", report.title);
      const statusText = report.status === "resolved" ? "Selesai" : report.status === "in_progress" ? "Sedang diperiksa" : "Menunggu admin";
      const status = makeFeedbackNode("div", "feedback-note", statusText + " · " + formatFeedbackDate(report.created_at));
      card.append(title, status);
      if (report.admin_reply) {
        const reply = makeFeedbackNode("div", "feedback-reply");
        reply.append(makeFeedbackNode("strong", "", "Balasan admin"), makeFeedbackNode("div", "", report.admin_reply));
        card.append(reply);
      }
      myReports.append(card);
    }
  }

  await loadMyIssueReports();

  const issueForm = makeFeedbackNode("form", "feedback-form");
  const typeLabel = makeFeedbackNode("label", "", "Jenis laporan");
  typeLabel.htmlFor = "issueCategory";
  const category = makeFeedbackNode("select");
  category.id = "issueCategory";
  for (const [value, label] of [["bug","Bug / error"],["script","Script tidak berjalan"],["download","Masalah download"],["other","Lainnya"]]) {
    const option = makeFeedbackNode("option", "", label);
    option.value = value;
    category.append(option);
  }
  const titleLabel = makeFeedbackNode("label", "", "Judul masalah");
  titleLabel.htmlFor = "issueTitle";
  const title = makeFeedbackNode("input");
  title.id = "issueTitle";
  title.maxLength = 120;
  title.required = true;
  title.placeholder = "Contoh: Script berhenti saat dijalankan";
  const detailLabel = makeFeedbackNode("label", "", "Detail masalah");
  detailLabel.htmlFor = "issueDescription";
  const description = makeFeedbackNode("textarea");
  description.id = "issueDescription";
  description.maxLength = 3000;
  description.required = true;
  description.placeholder = "Tuliskan langkah yang dilakukan dan pesan error yang muncul. Jangan sertakan password atau token.";
  const submitIssue = makeFeedbackNode("button", "button", "Kirim laporan");
  submitIssue.type = "submit";
  const issueStatus = makeFeedbackNode("p", "feedback-note", "");
  issueForm.append(typeLabel, category, titleLabel, title, detailLabel, description, submitIssue, issueStatus);
  issueForm.addEventListener("submit", async event => {
    event.preventDefault();
    submitIssue.disabled = true;
    issueStatus.textContent = "Mengirim laporan...";
    const { error } = await supabase.from("issue_reports").insert({
      product_id: product.id,
      category: category.value,
      title: title.value.trim(),
      description: description.value.trim()
    });
    if (error) {
      issueStatus.textContent = "Laporan gagal dikirim: " + error.message;
      submitIssue.disabled = false;
      return;
    }
    issueStatus.textContent = "Laporan berhasil dikirim. Admin akan memeriksanya.";
    issueForm.reset();
    await loadMyIssueReports();
  });
  issueFormArea.append(issueForm);
}


loadDetail();
