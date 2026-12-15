import { supabase } from "./supabase.js";

const STORAGE_KEY = "m61hub_cart_v1";
const list = document.getElementById("cartList");
const summary = document.getElementById("summary");
const totalNode = document.getElementById("cartTotal");
const subtotalNode = document.getElementById("cartSubtotal");
const discountNode = document.getElementById("cartDiscount");
const couponInput = document.getElementById("couponCode");
const applyCouponButton = document.getElementById("applyCouponButton");
const couponStatus = document.getElementById("couponStatus");
const checkoutButton = document.getElementById("checkoutButton");
const statusNode = document.getElementById("cartStatus");
const successPanel = document.getElementById("checkoutSuccess");
const successDetails = document.getElementById("checkoutSuccessDetails");
const successWhatsApp = document.getElementById("checkoutWhatsApp");

function readCart() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? [...new Set(value.filter(x => typeof x === "string"))].slice(0, 20) : [];
  } catch { return []; }
}
function saveCart(ids) { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); }
function money(value) {
  return new Intl.NumberFormat("id-ID", {style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value);
}
let cartIds = readCart();
let products = [];
let appliedCoupon = "";

function render() {
  list.replaceChildren();
  if (!products.length) {
    summary.hidden = true;
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Keranjang masih kosong. Tambahkan produk Paid dari halaman detail produk.";
    list.append(empty);
    return;
  }
  let total = 0;
  for (const product of products) {
    total += Number(product.price_idr);
    const card = document.createElement("article");
    card.className = "cart-item";
    const info = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = product.title;
    const price = document.createElement("div");
    price.className = "price";
    price.textContent = money(product.price_idr);
    info.append(title, price);
    const remove = document.createElement("button");
    remove.className = "remove";
    remove.type = "button";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => {
      cartIds = cartIds.filter(id => id !== product.id);
      saveCart(cartIds);
      products = products.filter(item => item.id !== product.id);
      appliedCoupon = "";
      couponInput.value = "";
      couponStatus.textContent = "Keranjang berubah. Terapkan ulang voucher jika diperlukan.";
      render();
    });
    card.append(info, remove);
    list.append(card);
  }
  subtotalNode.textContent = money(total);
  discountNode.textContent = appliedCoupon ? "Diskon dihitung saat checkout" : money(0);
  totalNode.textContent = appliedCoupon ? "Dihitung saat checkout" : money(total);
  summary.hidden = false;
}

applyCouponButton.addEventListener("click", async () => {
  const code = couponInput.value.trim().toUpperCase();
  if (!code) {
    appliedCoupon = "";
    couponStatus.textContent = "Masukkan kode voucher terlebih dahulu.";
    render();
    return;
  }
  if (!products.length) return;
  applyCouponButton.disabled = true;
  couponStatus.textContent = "Memeriksa kode voucher...";
  const {data, error} = await supabase.rpc("preview_cart_coupon", {
    p_product_ids: products.map(p => p.id),
    p_coupon_code: code
  });
  applyCouponButton.disabled = false;
  if (error) {
    appliedCoupon = "";
    couponStatus.textContent = "Voucher tidak dapat digunakan: " + error.message;
    render();
    return;
  }
  appliedCoupon = code;
  couponStatus.textContent = "Voucher valid! Diskon " + money(data.discount_idr) + " · Total " + money(data.total_after_discount_idr);
  discountNode.textContent = "−" + money(data.discount_idr);
  totalNode.textContent = money(data.total_after_discount_idr);
});

async function loadCart() {
  if (!cartIds.length) { render(); return; }
  const {data, error} = await supabase.from("products")
    .select("id,slug,title,price_idr,access_type,status")
    .in("id", cartIds);
  if (error) {
    statusNode.textContent = "Gagal memuat keranjang: " + error.message;
    render();
    return;
  }
  products = (data || []).filter(p => p.status === "published" && p.access_type === "premium");
  cartIds = products.map(p => p.id);
  saveCart(cartIds);
  render();
}

checkoutButton.addEventListener("click", async () => {
  if (!products.length) return;
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) {
    window.location.href = "./login.html?redirect=" + encodeURIComponent("./cart.html");
    return;
  }
  // Open a temporary tab directly from the click so the WhatsApp handoff is not blocked.
  const waWindow = window.open("about:blank", "_blank");
  checkoutButton.disabled = true;
  checkoutButton.textContent = "Membuat checkout...";
  statusNode.textContent = "";
  const {data, error} = await supabase.rpc("create_premium_cart_orders_with_coupon", {
    p_product_ids: products.map(p => p.id),
    p_coupon_code: appliedCoupon || null
  });
  if (error) {
    if (waWindow) waWindow.close();
    statusNode.textContent = "Checkout gagal: " + error.message;
    checkoutButton.disabled = false;
    checkoutButton.textContent = "Checkout semua produk";
    return;
  }
  const message = [
    "Halo Admin M61 Hub, saya ingin konfirmasi pembayaran untuk checkout keranjang.",
    "Email akun: " + user.email,
    "Checkout Group ID: " + data.cart_group_id,
    "Jumlah produk: " + data.item_count,
    "Order IDs: " + (data.order_ids || []).join(", "),
    "Subtotal: " + money(data.subtotal_idr),
    "Diskon voucher: " + money(data.discount_idr),
    "Kode voucher: " + (data.coupon_code || "Tidak ada"),
    "Total: " + money(data.total_idr),
    "Mohon arahan pembayaran. Terima kasih."
  ].join("\n");
  const waUrl = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
  successDetails.textContent = "Checkout " + data.cart_group_id + " berhasil dibuat dengan " + data.item_count + " produk. Total " + money(data.total_idr) + ". Pesanan tersimpan dan bisa dipantau di My Library.";
  successWhatsApp.href = waUrl;
  successPanel.hidden = false;
  if (waWindow) {
    waWindow.location.href = waUrl;
  } else {
    statusNode.textContent = "Checkout berhasil dibuat. Gunakan tombol WhatsApp di bawah untuk mengirim konfirmasi pembayaran.";
  }
  successPanel.scrollIntoView({behavior:"smooth",block:"start"});
  cartIds = [];
  products = [];
  appliedCoupon = "";
  couponInput.value = "";
  saveCart(cartIds);
  render();
  checkoutButton.disabled = false;
  checkoutButton.textContent = "Checkout semua produk";
});

loadCart();
