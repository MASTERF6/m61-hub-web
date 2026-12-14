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
      const notice = document.createElement("div");
      notice.className = "notice";
      notice.textContent = "Produk ini memerlukan akses premium. Konten produk tetap terlindungi dan belum dapat dibuka dari halaman publik. Sistem verifikasi pembelian dan library akan ditambahkan pada tahap berikutnya.";
      accessArea.append(notice);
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

async function loadFreeDelivery(productId) {
  const { data, error } = await supabase
    .from("product_deliveries")
    .select("content")
    .eq("product_id", productId)
    .maybeSingle();

  if (error) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "Akses konten gratis belum siap. Jalankan file database/product-delivery.sql di Supabase SQL Editor terlebih dahulu.";
    accessArea.append(notice);
    return;
  }

  if (!data?.content) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = "Produk ini gratis, tetapi kontennya belum diunggah oleh admin.";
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
