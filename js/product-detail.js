import { supabase } from "./supabase.js";

const state = document.getElementById("detailState");
const panel = document.getElementById("detailPanel");
const accessArea = document.getElementById("accessArea");
const PRODUCT_FILES_BUCKET = "m61-product-files";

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

loadDetail();
