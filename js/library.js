import { supabase } from "./supabase.js";

const state = document.getElementById("libraryState");
const items = document.getElementById("libraryItems");
const history = document.getElementById("orderHistory");
const PRODUCT_FILES_BUCKET = "m61-product-files";

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function price(value) {
  return new Intl.NumberFormat("id-ID", {style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value || 0);
}

async function initialize() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    state.textContent = "Silakan login untuk melihat library.";
    const link = node("a","btn","Login");
    link.href = "./login.html";
    state.append(link);
    history.textContent = "Login diperlukan.";
    return;
  }

  const { data: entitlements, error } = await supabase
    .from("product_entitlements")
    .select("id,granted_at,expires_at,products(id,slug,title,description,category,price_idr,product_deliveries(content))")
    .order("granted_at", {ascending:false});

  if (error) {
    state.textContent = "Library belum dapat dimuat. Pastikan database/orders-and-access.sql sudah dijalankan. " + error.message;
  } else {
    const available = (entitlements || []).filter(row => row.products);
    const activeCount = available.filter(row => !row.expires_at || new Date(row.expires_at).getTime() > Date.now()).length;
    state.textContent = available.length
      ? available.length + " produk di library · " + activeCount + " masih memiliki akses aktif."
      : "Belum ada produk premium di library. Setelah admin menyetujui pembayaran, produk akan muncul di sini.";
    items.replaceChildren();
    for (const row of available) {
      const product = row.products;
      const card = node("article","item");
      card.append(node("div","meta",String(product.category || "produk").toUpperCase() + " · " + price(product.price_idr)));
      card.append(node("h2","",product.title));
      card.append(node("p","muted",product.description || "Produk premium M61 Hub."));
      const expiresAt = row.expires_at ? new Date(row.expires_at) : null;
      const isExpired = expiresAt && expiresAt.getTime() <= Date.now();
      card.append(node("p", isExpired ? "status" : "meta", isExpired
        ? "Akses berakhir: " + expiresAt.toLocaleString("id-ID")
        : expiresAt ? "Akses sampai: " + expiresAt.toLocaleString("id-ID") : "Akses tanpa batas waktu"));
      if (isExpired) {
        card.append(node("p","muted","Masa akses produk ini sudah berakhir. Hubungi admin untuk meminta perpanjangan akses."));
        const message = [
          "Halo Admin M61 Hub, saya ingin memperpanjang akses produk.",
          "Produk: " + (product.title || "Tidak diketahui"),
          "Email akun: " + (user.email || "Tidak tersedia"),
          "Status: akses telah berakhir pada " + expiresAt.toLocaleString("id-ID"),
          "Mohon info cara memperpanjang akses. Terima kasih."
        ].join("\\n");
        const contact = node("a","btn","Perpanjang Akses via WhatsApp");
        contact.href = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
        contact.target = "_blank";
        contact.rel = "noopener noreferrer";
        contact.setAttribute("aria-label","Hubungi admin M61 Hub untuk memperpanjang akses " + (product.title || "produk"));
        card.append(contact);
        items.append(card);
        continue;
      }
      const delivery = product.product_deliveries;
      const content = Array.isArray(delivery) ? delivery[0]?.content : delivery?.content;
      let hasPackageFile = false;
      const { data: files, error: filesError } = await supabase.storage
        .from(PRODUCT_FILES_BUCKET)
        .list(product.id, { limit: 20 });
      if (!filesError && files?.length) {
        const packageFile = files.find(file => /^package\.(lua|zip)$/i.test(file.name));
        if (packageFile) {
          hasPackageFile = true;
          const path = product.id + "/" + packageFile.name;
          const expiryMinutes = 10;
          const { data: signed, error: signedError } = await supabase.storage
            .from(PRODUCT_FILES_BUCKET)
            .createSignedUrl(path, expiryMinutes * 60, { download: packageFile.name });
          if (!signedError && signed?.signedUrl) {
            const download = node("a", "btn", "Unduh " + packageFile.name);
            download.href = signed.signedUrl;
            download.target = "_blank";
            download.rel = "noopener noreferrer";
            card.append(download);
            card.append(node("p","muted","Tautan unduhan sementara berlaku selama " + expiryMinutes + " menit."));
            if (/\.lua$/i.test(packageFile.name)) {
              const copyFile = node("button", "btn", "Salin isi file Lua");
              copyFile.type = "button";
              copyFile.addEventListener("click", async () => {
                copyFile.disabled = true;
                copyFile.textContent = "Membaca file...";
                try {
                  const { data: blob, error: blobError } = await supabase.storage
                    .from(PRODUCT_FILES_BUCKET).download(path);
                  if (blobError) throw blobError;
                  await navigator.clipboard.writeText(await blob.text());
                  copyFile.textContent = "Berhasil disalin";
                } catch (copyError) {
                  console.error("Lua copy failed:", copyError);
                  copyFile.textContent = "Gagal menyalin — gunakan Unduh";
                } finally {
                  copyFile.disabled = false;
                  window.setTimeout(() => { copyFile.textContent = "Salin isi file Lua"; }, 2500);
                }
              });
              card.append(copyFile);
            }
          }
        }
      }

      if (content) {
        const code = node("pre","code",content);
        const copy = node("button","btn","Salin konten");
        copy.type = "button";
        copy.addEventListener("click",async()=>{
          try { await navigator.clipboard.writeText(content); copy.textContent="Berhasil disalin"; }
          catch { copy.textContent="Gagal menyalin"; }
          window.setTimeout(()=>{copy.textContent="Salin konten";},2000);
        });
        card.append(code,copy);
      } else if (!hasPackageFile) {
        card.append(node("p","muted","Akses sudah aktif, tetapi konten atau file produk belum diunggah admin."));
      }
      items.append(card);
    }
  }

  const { data: orders, error: orderError } = await supabase
    .from("orders")
    .select("id,amount_idr,status,created_at,products(title)")
    .order("created_at",{ascending:false});
  if (orderError) {
    history.textContent = "Riwayat pesanan gagal dimuat: " + orderError.message;
    return;
  }
  history.replaceChildren();
  if (!orders?.length) {
    history.textContent = "Belum ada pesanan.";
    return;
  }
  for (const order of orders) {
    const row = node("div","order");
    row.append(node("strong","",order.products?.title || "Produk"));
    row.append(node("div","muted",price(order.amount_idr) + " · " + new Date(order.created_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})));
    row.append(node("div","status","Status: " + order.status));
    history.append(row);
  }
}

initialize();
