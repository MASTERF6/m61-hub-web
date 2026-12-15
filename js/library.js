import { supabase } from "./supabase.js";

const state = document.getElementById("libraryState");
const items = document.getElementById("libraryItems");
const history = document.getElementById("orderHistory");
const orderSummary = document.getElementById("orderSummary");
const orderFilters = document.getElementById("orderFilters");
const PRODUCT_FILES_BUCKET = "m61-product-files";
const PAYMENT_PROOF_BUCKET = "m61-payment-proofs";
let allOrders = [];
let activeFilter = "all";

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function price(value) {
  return new Intl.NumberFormat("id-ID", {style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value || 0);
}

function statusLabel(status) {
  return ({pending:"Menunggu konfirmasi",approved:"Disetujui",rejected:"Ditolak"})[status] || status || "Tidak diketahui";
}

function renderOrderHistory() {
  const counts = {pending:0,approved:0,rejected:0};
  for (const order of allOrders) counts[order.status] = (counts[order.status] || 0) + 1;
  orderSummary.textContent = allOrders.length
    ? allOrders.length + " item pesanan · " + counts.pending + " menunggu · " + counts.approved + " disetujui · " + counts.rejected + " ditolak."
    : "Belum ada pesanan.";

  history.replaceChildren();
  const filtered = activeFilter === "all" ? allOrders : allOrders.filter(order => order.status === activeFilter);
  if (!filtered.length) {
    history.textContent = activeFilter === "all" ? "Belum ada pesanan." : "Tidak ada pesanan dengan status ini.";
    return;
  }

  const groups = new Map();
  for (const order of filtered) {
    const key = order.cart_group_id || order.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(order);
  }

  for (const [groupId, group] of groups) {
    const card = node("article","item");
    const total = group.reduce((sum, order) => sum + Number(order.amount_idr || 0), 0);
    const groupStatus = group.every(order => order.status === group[0].status)
      ? group[0].status : "mixed";
    card.append(node("div","meta","PESANAN · " + new Date(group[0].created_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})));
    card.append(node("h2","",group.length > 1 ? group.length + " produk dalam satu checkout" : (group[0].products?.title || "Pesanan produk")));
    card.append(node("p","muted","Total pesanan: " + price(total)));
    if (groupStatus === "mixed") {
      card.append(node("p","status","Status: beberapa status"));
    } else {
      card.append(node("p","status","Status: " + statusLabel(groupStatus)));
    }

    const idRow = node("p","muted","ID checkout: " + groupId);
    const copyId = node("button","btn","Salin ID");
    copyId.type = "button";
    copyId.addEventListener("click",async()=>{
      try { await navigator.clipboard.writeText(groupId); copyId.textContent = "ID tersalin"; }
      catch { copyId.textContent = "Gagal menyalin"; }
      window.setTimeout(()=>{copyId.textContent="Salin ID";},1800);
    });
    idRow.append(" ",copyId);
    card.append(idRow);

    for (const order of group) {
      const line = node("div","order");
      line.append(node("strong","",order.products?.title || "Produk"));
      line.append(node("div","muted",price(order.amount_idr)));
      line.append(node("div","status","" + statusLabel(order.status)));
      const timeline = node("div","order-timeline");
      timeline.style.cssText = "display:grid;gap:7px;margin:12px 0;padding:12px;border:1px solid rgba(159,171,211,.13);border-radius:10px;background:#090e19";
      const steps = [
        {label:"Pesanan dibuat",time:order.created_at,done:true},
        {label:"Bukti pembayaran diunggah",time:order.payment_proof_uploaded_at,done:Boolean(order.payment_proof_uploaded_at)},
        {label:order.status === "rejected" ? "Pesanan ditolak" : "Pembayaran diverifikasi",time:order.reviewed_at,done:order.status === "approved" || order.status === "rejected"}
      ];
      for (const step of steps) {
        const row = node("div","", (step.done ? "● " : "○ ") + step.label + (step.time ? " · " + new Date(step.time).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}) : ""));
        row.style.cssText = "font-size:11px;line-height:1.6;color:" + (step.done ? "#c7b8ff" : "#78839c");
        timeline.append(row);
      }
      line.append(timeline);
      if (order.status === "pending") {
        line.append(node("p","muted","Pesanan menunggu pemeriksaan pembayaran oleh admin."));
        if (order.payment_proof_url) {
          const proofLink = node("a","btn","Lihat bukti pembayaran");
          proofLink.href = order.payment_proof_url;
          proofLink.target = "_blank";
          proofLink.rel = "noopener noreferrer";
          line.append(proofLink);
          line.append(node("p","muted","Bukti pembayaran sudah diunggah. Kamu masih bisa menggantinya sebelum pesanan diproses."));
        }
        const proofLabel = node("label","muted",order.payment_proof_url ? "Ganti foto bukti pembayaran" : "Upload foto bukti pembayaran");
        proofLabel.style.display = "block";
        proofLabel.style.marginTop = "10px";
        const proofInput = node("input","");
        proofInput.type = "file";
        proofInput.accept = "image/jpeg,image/png,image/webp";
        proofInput.style.display = "block";
        proofInput.style.marginTop = "7px";
        const proofStatus = node("p","muted","");
        const uploadButton = node("button","btn",order.payment_proof_url ? "Ganti Bukti Pembayaran" : "Upload Bukti Pembayaran");
        uploadButton.type = "button";
        uploadButton.disabled = false;
        uploadButton.addEventListener("click",()=>uploadPaymentProof(order,proofInput,uploadButton,proofStatus));
        line.append(proofLabel,proofInput,uploadButton,proofStatus);
      } else if (order.status === "approved") {
        line.append(node("p","muted","Pesanan disetujui. Periksa bagian My Library untuk melihat akses produk."));
      } else if (order.status === "rejected") {
        line.append(node("p","muted","Pesanan ditolak. Hubungi admin jika kamu merasa ini keliru."));
      }
      card.append(line);
    }
    history.append(card);
  }
}


async function uploadPaymentProof(order,input,button,status){
  const file=input.files?.[0];
  if(!file){status.textContent="Pilih foto bukti pembayaran terlebih dahulu.";return;}
  const allowed=["image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)){status.textContent="Format harus JPG, PNG, atau WebP.";return;}
  if(file.size>5*1024*1024){status.textContent="Ukuran foto maksimal 5 MB.";return;}
  button.disabled=true;status.textContent="Mengunggah bukti pembayaran...";
  const extension=({ "image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.type];
  const path=liveLibraryUser.id+"/"+order.id+"/proof."+extension;
  try{
    const {error:uploadError}=await supabase.storage.from(PAYMENT_PROOF_BUCKET).upload(path,file,{upsert:true,contentType:file.type,cacheControl:"3600"});
    if(uploadError)throw uploadError;
    const {error:saveError}=await supabase.from("payment_proofs").upsert({order_id:order.id,user_id:liveLibraryUser.id,storage_path:path,mime_type:file.type,uploaded_at:new Date().toISOString()},{onConflict:"order_id"});
    if(saveError)throw saveError;
    status.textContent="Bukti pembayaran berhasil diunggah.";
    await initialize();
  }catch(error){
    console.error("Payment proof upload failed:",error);
    status.textContent="Gagal mengunggah: "+(error.message||"Kesalahan tidak diketahui");
  }finally{button.disabled=false;}
}

async function initialize() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    state.textContent = "Silakan login untuk melihat library.";
    const link = node("a","btn","Login");
    link.href = "./login.html";
    state.append(link);
    history.textContent = "Login diperlukan.";
    orderSummary.textContent = "Login diperlukan.";
    return;
  }

  const { data: entitlements, error } = await supabase
    .from("product_entitlements")
    .select("id,granted_at,expires_at,products(id,slug,title,description,category,price_idr,product_deliveries(content))")
    .order("granted_at", {ascending:false});

  if (error) {
    state.textContent = "Library belum dapat dimuat. " + error.message;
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
      card.append(node("p",isExpired ? "status" : "meta",isExpired
        ? "Akses berakhir: " + expiresAt.toLocaleString("id-ID")
        : expiresAt ? "Akses sampai: " + expiresAt.toLocaleString("id-ID") : "Akses tanpa batas waktu"));
      if (isExpired) {
        card.append(node("p","muted","Masa akses produk ini sudah berakhir. Hubungi admin untuk meminta perpanjangan akses."));
        const message = ["Halo Admin M61 Hub, saya ingin memperpanjang akses produk.","Produk: " + product.title,"Email akun: " + (user.email || "Tidak tersedia"),"Mohon info cara memperpanjang akses. Terima kasih."].join("\n");
        const contact = node("a","btn","Perpanjang Akses via WhatsApp");
        contact.href = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
        contact.target = "_blank";
        contact.rel = "noopener noreferrer";
        card.append(contact);
        items.append(card);
        continue;
      }

      const delivery = product.product_deliveries;
      const content = Array.isArray(delivery) ? delivery[0]?.content : delivery?.content;
      let hasPackageFile = false;
      const { data: files, error: filesError } = await supabase.storage.from(PRODUCT_FILES_BUCKET).list(product.id,{limit:20});
      if (!filesError && files?.length) {
        const packageFile = files.find(file => /^package\.(lua|zip)$/i.test(file.name));
        if (packageFile) {
          hasPackageFile = true;
          const path = product.id + "/" + packageFile.name;
          const expiryMinutes = 10;
          const { data: signed, error: signedError } = await supabase.storage.from(PRODUCT_FILES_BUCKET).createSignedUrl(path,expiryMinutes*60,{download:packageFile.name});
          if (!signedError && signed?.signedUrl) {
            const download = node("a","btn","Unduh " + packageFile.name);
            download.href = signed.signedUrl;
            download.target = "_blank";
            download.rel = "noopener noreferrer";
            card.append(download);
            card.append(node("p","muted","Tautan unduhan sementara berlaku selama " + expiryMinutes + " menit."));
            if (/\.lua$/i.test(packageFile.name)) {
              const copyFile = node("button","btn","Salin isi file Lua");
              copyFile.type = "button";
              copyFile.addEventListener("click",async()=>{
                copyFile.disabled = true;
                copyFile.textContent = "Membaca file...";
                try {
                  const {data:blob,error:blobError} = await supabase.storage.from(PRODUCT_FILES_BUCKET).download(path);
                  if (blobError) throw blobError;
                  await navigator.clipboard.writeText(await blob.text());
                  copyFile.textContent = "Berhasil disalin";
                } catch(copyError) {
                  console.error("Lua copy failed:",copyError);
                  copyFile.textContent = "Gagal menyalin — gunakan Unduh";
                } finally {
                  copyFile.disabled = false;
                  window.setTimeout(()=>{copyFile.textContent="Salin isi file Lua";},2500);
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

  const {data:orders,error:orderError} = await supabase
    .from("orders")
    .select("id,cart_group_id,amount_idr,status,created_at,reviewed_at,products(title),payment_proofs(storage_path,uploaded_at)")
    .order("created_at",{ascending:false});
  if (orderError) {
    orderSummary.textContent = "Riwayat pesanan gagal dimuat.";
    history.textContent = orderError.message;
    return;
  }
  allOrders = await Promise.all((orders || []).map(async order=>{
    const proof = Array.isArray(order.payment_proofs) ? order.payment_proofs[0] : order.payment_proofs;
    if (!proof?.storage_path) return order;
    const {data:signed,error:signedError}=await supabase.storage.from(PAYMENT_PROOF_BUCKET).createSignedUrl(proof.storage_path,3600);
    return {...order,payment_proof_uploaded_at:proof.uploaded_at,payment_proof_url:signedError?null:signed?.signedUrl||null};
  }));
  renderOrderHistory();
}

if (orderFilters) {
  orderFilters.addEventListener("click",event=>{
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    activeFilter = button.dataset.status;
    for (const candidate of orderFilters.querySelectorAll("button[data-status]")) {
      candidate.style.opacity = candidate === button ? "1" : ".65";
    }
    renderOrderHistory();
  });
}

initialize().catch(error=>{
  console.error("Library initialization failed:",error);
  state.textContent = "Terjadi kesalahan saat memuat library. Coba muat ulang halaman.";
  history.textContent = "Riwayat pesanan tidak dapat dimuat.";
});


// Keep My Library and order history synchronized with server-side changes.
const {data:{user:liveLibraryUser}}=await supabase.auth.getUser();
if(liveLibraryUser){
  let libraryReloading=false;
  const reloadLibrary=async()=>{if(libraryReloading)return;libraryReloading=true;try{await initialize()}catch(e){console.warn("Live library refresh failed:",e)}finally{libraryReloading=false}};
  const libraryChannel=supabase.channel("library-live:"+liveLibraryUser.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"user_id=eq."+liveLibraryUser.id},reloadLibrary)
    .on("postgres_changes",{event:"*",schema:"public",table:"product_entitlements",filter:"user_id=eq."+liveLibraryUser.id},reloadLibrary)
    .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Library realtime:",status)});
  window.addEventListener("beforeunload",()=>supabase.removeChannel(libraryChannel));
}
