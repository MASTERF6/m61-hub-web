import { supabase } from "./supabase.js";

const list = document.getElementById("productList");
const form = document.getElementById("productForm");
const pageMessage = document.getElementById("pageMessage");
const saveButton = document.getElementById("saveButton");
const accessType = document.getElementById("accessType");
const deliveryField = document.getElementById("deliveryField");
const deliveryInput = document.getElementById("delivery");

const fields = {
  title: document.getElementById("title"),
  slug: document.getElementById("slug"),
  category: document.getElementById("category"),
  shortDescription: document.getElementById("shortDescription"),
  description: document.getElementById("description"),
  accessType,
  price: document.getElementById("price"),
  status: document.getElementById("status"),
  coverUrl: document.getElementById("coverUrl")
};

let products = [];
let selectedId = null;
let slugManuallyEdited = false;

function showMessage(message, type = "success") {
  pageMessage.textContent = message;
  pageMessage.className = "message show " + type;
}

function clearMessage() {
  pageMessage.textContent = "";
  pageMessage.className = "message";
}

function slugify(value) {
  return value.toLocaleLowerCase("id-ID")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function resetForm() {
  selectedId = null;
  slugManuallyEdited = false;
  form.reset();
  fields.price.value = "0";
  fields.accessType.value = "free";
  fields.status.value = "draft";
  deliveryInput.value = "";
  document.getElementById("formTitle").textContent = "Produk baru";
  saveButton.textContent = "Simpan produk";
  updateAccessFields();
  renderList();
  clearMessage();
}

function updateAccessFields() {
  const isFree = fields.accessType.value === "free";
  deliveryField.classList.toggle("hidden", !isFree);
  fields.price.disabled = isFree;
  if (isFree) fields.price.value = "0";
  else if (Number(fields.price.value) <= 0) fields.price.value = "15000";
}

function formatPrice(product) {
  if (product.access_type === "free") return "Gratis";
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0
  }).format(product.price_idr);
}

function renderList() {
  list.replaceChildren();
  if (!products.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Belum ada produk. Tekan + Produk baru untuk mulai.";
    list.append(empty);
    return;
  }

  for (const product of products) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "product-row" + (product.id === selectedId ? " active" : "");
    const title = document.createElement("strong");
    title.textContent = product.title;
    const meta = document.createElement("span");
    meta.textContent = product.status.toUpperCase() + " · " + formatPrice(product);
    button.append(title, meta);
    button.addEventListener("click", () => selectProduct(product.id));
    list.append(button);
  }
}

async function loadProducts() {
  list.textContent = "Memuat produk...";
  const { data, error } = await supabase
    .from("products")
    .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, status, created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;
  products = data || [];
  renderList();
}

async function selectProduct(id) {
  clearMessage();
  const product = products.find((item) => item.id === id);
  if (!product) return;

  selectedId = id;
  slugManuallyEdited = true;
  fields.title.value = product.title || "";
  fields.slug.value = product.slug || "";
  fields.category.value = product.category || "other";
  fields.shortDescription.value = product.short_description || "";
  fields.description.value = product.description || "";
  fields.accessType.value = product.access_type || "free";
  fields.price.value = String(product.price_idr || 0);
  fields.status.value = product.status || "draft";
  fields.coverUrl.value = product.cover_url || "";
  deliveryInput.value = "";
  document.getElementById("formTitle").textContent = "Edit produk";
  saveButton.textContent = "Simpan perubahan";
  updateAccessFields();
  renderList();

  if (product.access_type === "free") {
    const { data, error } = await supabase
      .from("product_deliveries")
      .select("content")
      .eq("product_id", id)
      .maybeSingle();
    if (error) {
      showMessage("Produk terbuka, tetapi konten gratis gagal dimuat: " + error.message, "error");
      return;
    }
    deliveryInput.value = data?.content || "";
  }
}

function validateForm() {
  const title = fields.title.value.trim();
  const slug = fields.slug.value.trim();
  const price = Number(fields.price.value);
  const cover = fields.coverUrl.value.trim();

  if (!title || !slug) return "Nama produk dan slug wajib diisi.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.";
  if (fields.accessType.value === "premium" && (!Number.isInteger(price) || price <= 0)) return "Harga produk premium harus lebih dari 0.";
  if (fields.accessType.value === "free" && price !== 0) return "Produk gratis harus memiliki harga 0.";
  if (cover) {
    try {
      if (new URL(cover).protocol !== "https:") return "URL cover harus menggunakan HTTPS.";
    } catch {
      return "URL cover tidak valid.";
    }
  }
  if (fields.accessType.value === "free" && fields.status.value === "published" && !deliveryInput.value.trim()) {
    return "Isi konten produk gratis sebelum memublikasikannya.";
  }
  return "";
}

async function saveProduct(event) {
  event.preventDefault();
  clearMessage();
  const validation = validateForm();
  if (validation) {
    showMessage(validation, "error");
    return;
  }

  saveButton.disabled = true;
  saveButton.textContent = "Menyimpan...";
  const payload = {
    title: fields.title.value.trim(),
    slug: fields.slug.value.trim(),
    category: fields.category.value,
    short_description: fields.shortDescription.value.trim(),
    description: fields.description.value.trim(),
    access_type: fields.accessType.value,
    price_idr: fields.accessType.value === "free" ? 0 : Number(fields.price.value),
    cover_url: fields.coverUrl.value.trim() || null,
    status: fields.status.value
  };

  try {
    let savedProduct;
    if (selectedId) {
      const { data, error } = await supabase
        .from("products")
        .update(payload)
        .eq("id", selectedId)
        .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, status, created_at")
        .single();
      if (error) throw error;
      savedProduct = data;
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("products")
        .insert({ ...payload, created_by: user?.id || null })
        .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, status, created_at")
        .single();
      if (error) throw error;
      savedProduct = data;
      selectedId = data.id;
    }

    if (savedProduct.access_type === "free" && deliveryInput.value.trim()) {
      const { error } = await supabase
        .from("product_deliveries")
        .upsert({
          product_id: savedProduct.id,
          content: deliveryInput.value
        }, { onConflict: "product_id" });
      if (error) throw error;
    }

    await loadProducts();
    await selectProduct(savedProduct.id);
    showMessage("Produk berhasil disimpan. Status: " + savedProduct.status + ".", "success");
  } catch (error) {
    console.error("Save product failed:", error);
    showMessage("Gagal menyimpan produk: " + (error.message || "Kesalahan tidak diketahui"), "error");
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = selectedId ? "Simpan perubahan" : "Simpan produk";
  }
}

async function initialize() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = "./login.html";
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.role !== "admin") {
    document.querySelector("main").replaceChildren();
    const message = document.createElement("section");
    message.className = "panel";
    const title = document.createElement("h1");
    title.textContent = "Akses ditolak";
    const detail = document.createElement("p");
    detail.className = "muted";
    detail.textContent = "Halaman ini hanya tersedia untuk akun administrator.";
    const link = document.createElement("a");
    link.href = "./dashboard.html";
    link.textContent = "Kembali ke dashboard";
    link.className = "btn";
    message.append(title, detail, link);
    document.querySelector("main").append(message);
    return;
  }

  try {
    await loadProducts();
  } catch (loadError) {
    console.error("Load products failed:", loadError);
    showMessage("Gagal memuat produk. Pastikan SQL marketplace sudah dijalankan dan akun admin memiliki izin.", "error");
    list.textContent = "Produk gagal dimuat.";
  }
}

fields.title.addEventListener("input", () => {
  if (!slugManuallyEdited && !selectedId) fields.slug.value = slugify(fields.title.value);
});
fields.slug.addEventListener("input", () => { slugManuallyEdited = true; });
fields.accessType.addEventListener("change", updateAccessFields);
form.addEventListener("submit", saveProduct);
document.getElementById("newButton").addEventListener("click", resetForm);
document.getElementById("resetButton").addEventListener("click", resetForm);
document.getElementById("reloadButton").addEventListener("click", async () => {
  try {
    await loadProducts();
    showMessage("Daftar produk diperbarui.");
  } catch (error) {
    showMessage("Gagal memuat ulang: " + error.message, "error");
  }
});


const ordersList = document.getElementById("ordersList");
const ordersMessage = document.getElementById("ordersMessage");
const orderSearch = document.getElementById("orderSearch");
let orders = [];

function formatOrderDate(value) {
  return new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function renderOrders() {
  const term = orderSearch.value.trim().toLowerCase();
  const filtered = orders.filter((order) => (order.buyer_email || "").toLowerCase().includes(term));
  ordersList.replaceChildren();
  if (!filtered.length) {
    ordersMessage.textContent = term ? "Tidak ada pesanan untuk email tersebut." : "Belum ada pesanan.";
    return;
  }
  ordersMessage.textContent = filtered.length + " pesanan ditampilkan.";
  for (const order of filtered) {
    const card = document.createElement("article");
    card.className = "order-card";
    const title = document.createElement("strong");
    title.textContent = order.products?.title || "Produk tidak tersedia";
    const email = document.createElement("div");
    email.className = "order-meta";
    email.textContent = "Pembeli: " + order.buyer_email;
    const detail = document.createElement("div");
    detail.className = "order-meta";
    detail.textContent = "ID: " + order.id + " · " + formatPrice({access_type:"premium",price_idr:order.amount_idr}) + " · " + formatOrderDate(order.created_at);
    const status = document.createElement("div");
    status.className = "order-status";
    status.textContent = "Status: " + order.status;
    card.append(title,email,detail,status);
    if (order.status === "pending") {
      const actions = document.createElement("div");
      actions.className = "order-actions";
      const approve = document.createElement("button");
      approve.type = "button";
      approve.className = "btn primary";
      approve.textContent = "Berikan Akses";
      approve.addEventListener("click", () => reviewOrder(order.id, "admin_approve_order", approve));
      const reject = document.createElement("button");
      reject.type = "button";
      reject.className = "btn danger";
      reject.textContent = "Tolak";
      reject.addEventListener("click", () => reviewOrder(order.id, "admin_reject_order", reject));
      actions.append(approve,reject);
      card.append(actions);
    }
    ordersList.append(card);
  }
}

async function loadOrders() {
  ordersMessage.textContent = "Memuat pesanan...";
  const { data, error } = await supabase
    .from("orders")
    .select("id,user_id,product_id,buyer_email,amount_idr,status,created_at,products(title)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  orders = data || [];
  renderOrders();
}

async function reviewOrder(orderId, rpcName, button) {
  if (!window.confirm(rpcName === "admin_approve_order"
    ? "Pembayaran sudah benar-benar diverifikasi dan akses akan diberikan?"
    : "Tolak pesanan ini?")) return;
  button.disabled = true;
  const { error } = await supabase.rpc(rpcName, { p_order_id: orderId });
  if (error) {
    showMessage("Gagal memproses pesanan: " + error.message, "error");
    button.disabled = false;
    return;
  }
  showMessage(rpcName === "admin_approve_order"
    ? "Pesanan disetujui dan akses produk telah diberikan."
    : "Pesanan ditolak.", "success");
  await loadOrders();
}

orderSearch.addEventListener("input", renderOrders);
document.getElementById("reloadOrdersButton").addEventListener("click", async () => {
  try { await loadOrders(); } catch (error) { ordersMessage.textContent = "Gagal memuat pesanan: " + error.message; }
});

updateAccessFields();
initialize().then(async () => {
  if (ordersList && !document.querySelector(".dashboard-container")) {
    try { await loadOrders(); } catch (error) { ordersMessage.textContent = "Gagal memuat pesanan: " + error.message; }
  }
});

