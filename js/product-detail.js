import { supabase } from "./supabase.js";

const state = document.getElementById("detailState");
const panel = document.getElementById("detailPanel");
const accessArea = document.getElementById("accessArea");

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

async function loadDetail() {
  const slug = new URLSearchParams(window.location.search).get("slug");
  if (!slug || slug.length > 120) {
    showState("Produk tidak ditemukan. Silakan kembali ke katalog.");
    return;
  }

  try {
    const { data: product, error } = await supabase
      .from("products")
      .select("id, slug, title, description, short_description, category, access_type, price_idr, status")
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    if (error) throw error;
    if (!product) {
      showState("Produk tidak ditemukan atau belum dipublikasikan.");
      return;
    }

    document.title = product.title + " — M61 Hub";
    document.getElementById("productCategory").textContent = product.category;
    document.getElementById("productAccess").textContent =
      product.access_type === "free" ? "Free product" : "Premium product";
    document.getElementById("productTitle").textContent = product.title;
    document.getElementById("productDescription").textContent =
      product.description || product.short_description || "Belum ada deskripsi.";
    const price = document.getElementById("productPrice");
    price.textContent = formatPrice(product);
    price.className = "price " + (product.access_type === "free" ? "free" : "premium");

    accessArea.replaceChildren();

    if (product.access_type === "premium") {
      await loadPremiumAccess(product);
    } else {
      await loadFreeDelivery(product.id);
    }

    state.hidden = true;
    panel.hidden = false;
  } catch (error) {
    console.error("Product detail load failed:", error);
    showState("Detail produk gagal dimuat. Pastikan SQL katalog dan kebijakan database sudah dijalankan.");
  }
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
      notice.textContent = "Akses premium aktif untuk akun " + user.email + ". Konten produk tersedia di bawah ini.";
      accessArea.append(notice);
      await loadFreeDelivery(product.id);
      return;
    }
  }

  const notice = document.createElement("div");
  notice.className = "notice";
  notice.textContent = "Produk premium. Buat pesanan, lanjutkan konfirmasi melalui WhatsApp bisnis, lalu tunggu admin memverifikasi pembayaran sebelum akses diberikan.";
  const buy = document.createElement("button");
  buy.type = "button";
  buy.className = "button";
  buy.textContent = "Buat Pesanan Premium";
  const feedback = document.createElement("p");
  feedback.className = "description";
  feedback.style.marginTop = "12px";
  buy.addEventListener("click", async () => {
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (!currentUser) {
      window.location.href = "./login.html";
      return;
    }
    buy.disabled = true;
    buy.textContent = "Membuat pesanan...";
    feedback.textContent = "";
    const { data: orderId, error } = await supabase.rpc("create_premium_order", {
      p_product_id: product.id
    });
    if (error) {
      feedback.textContent = error.message || "Pesanan gagal dibuat.";
      buy.disabled = false;
      buy.textContent = "Buat Pesanan Premium";
      return;
    }
    const message = [
      "Halo Admin M61 Hub, saya ingin konfirmasi pesanan premium.",
      "Produk: " + product.title,
      "Email akun: " + currentUser.email,
      "Order ID: " + orderId,
      "Harga: " + formatPrice(product),
      "Mohon arahan pembayaran. Terima kasih."
    ].join("\n");
    const link = document.createElement("a");
    link.className = "button";
    link.href = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Lanjutkan ke WhatsApp";
    feedback.textContent = "Pesanan berhasil dibuat dengan status MENUNGGU. Jangan tutup halaman sebelum melanjutkan konfirmasi.";
    accessArea.append(link);
    buy.textContent = "Pesanan Dibuat";
    buy.disabled = true;
  });
  accessArea.append(notice, buy, feedback);
}

async function loadFreeDelivery(productId) {
  const { data, error } = await supabase
    .from("product_deliveries")
    .select("content")
    .eq("product_id", productId)
    .maybeSingle();

  if (error) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "Konten produk belum siap. Pastikan tabel product_deliveries sudah dibuat di Supabase.";
    accessArea.append(notice);
    return;
  }

  if (!data?.content) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "Konten produk belum diunggah oleh admin.";
    accessArea.append(notice);
    return;
  }

  const section = document.createElement("section");
  section.className = "delivery";
  const heading = document.createElement("h2");
  heading.textContent = "Konten produk";
  const code = document.createElement("pre");
  code.className = "code";
  code.textContent = data.content;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "button";
  copy.textContent = "Salin konten";

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.content);
      copy.textContent = "Berhasil disalin";
    } catch {
      copy.textContent = "Gagal menyalin — pilih teks secara manual";
    }
    window.setTimeout(() => { copy.textContent = "Salin konten"; }, 2200);
  });

  section.append(heading, code, copy);
  accessArea.append(section);
}

loadDetail();
