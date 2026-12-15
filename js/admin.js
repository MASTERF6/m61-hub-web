import { supabase } from "./supabase.js";

const list = document.getElementById("productList");
const form = document.getElementById("productForm");
const pageMessage = document.getElementById("pageMessage");
const saveButton = document.getElementById("saveButton");
const deleteButton = document.getElementById("deleteButton");
const accessType = document.getElementById("accessType");
const deliveryField = document.getElementById("deliveryField");
const deliveryInput = document.getElementById("delivery");
const productFileInput = document.getElementById("productFile");
const uploadFileButton = document.getElementById("uploadFileButton");
const fileUploadStatus = document.getElementById("fileUploadStatus");
const PRODUCT_FILES_BUCKET = "m61-product-files";
const PRODUCT_COVERS_BUCKET = "m61-product-covers";
const itemImageInput = document.getElementById("itemImageFile");
const uploadItemImageButton = document.getElementById("uploadItemImageButton");
const itemImageUploadStatus = document.getElementById("itemImageUploadStatus");
const itemImagePreview = document.getElementById("itemImagePreview");
const itemImagePreviewWrap = document.getElementById("itemImagePreviewWrap");
let itemImageObjectUrl = null;
const PRODUCT_SHOWCASE_BUCKET = "m61-product-showcases";
const showcaseVideoInput = document.getElementById("showcaseVideoFile");
const uploadShowcaseVideoButton = document.getElementById("uploadShowcaseVideoButton");
const showcaseVideoStatus = document.getElementById("showcaseVideoStatus");
const showcaseVideoPreview = document.getElementById("showcaseVideoPreview");
const showcaseVideoPreviewWrap = document.getElementById("showcaseVideoPreviewWrap");
let showcaseVideoObjectUrl = null;
const showcaseImagesInput=document.getElementById("showcaseImages"), uploadShowcaseImagesButton=document.getElementById("uploadShowcaseImagesButton"), showcaseImageGallery=document.getElementById("showcaseImageGallery"), showcaseImagesStatus=document.getElementById("showcaseImagesStatus");
const coverFileInput = document.getElementById("coverFile");
const uploadCoverButton = document.getElementById("uploadCoverButton");
const coverUploadStatus = document.getElementById("coverUploadStatus");
const coverPreview = document.getElementById("coverPreview");
const coverPreviewWrap = document.getElementById("coverPreviewWrap");
let coverObjectUrl = null;

const fields = {
  title: document.getElementById("title"),
  slug: document.getElementById("slug"),
  category: document.getElementById("category"),
  shortDescription: document.getElementById("shortDescription"),
  description: document.getElementById("description"),
  accessType,
  price: document.getElementById("price"),
  status: document.getElementById("status"),
  coverUrl: document.getElementById("coverUrl"),
  gameUrl: document.getElementById("gameUrl"),
  itemUrl: document.getElementById("itemUrl")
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
  deleteButton.classList.add("hidden");
  deleteButton.disabled = false;
  updateAccessFields();
  renderList();
  uploadFileButton.disabled = true;
  productFileInput.value = "";
  fileUploadStatus.textContent = "Simpan produk terlebih dahulu untuk mengaktifkan upload.";
  itemImageInput.value = "";
  uploadItemImageButton.disabled = true;
  showcaseImagesInput.value=""; uploadShowcaseImagesButton.disabled=true; showcaseImageGallery.replaceChildren(); showcaseImagesStatus.textContent="Simpan produk terlebih dahulu untuk mengaktifkan upload.";
  itemImageUploadStatus.textContent = "Simpan produk terlebih dahulu untuk mengaktifkan upload foto item.";
  itemImagePreviewWrap.classList.add("hidden");
  if (itemImageObjectUrl) URL.revokeObjectURL(itemImageObjectUrl);
  itemImageObjectUrl = null;
  coverFileInput.value = "";
  uploadCoverButton.disabled = true;
  coverUploadStatus.textContent = "Simpan produk terlebih dahulu untuk mengaktifkan upload cover.";
  coverPreviewWrap.classList.add("hidden");
  if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
  coverObjectUrl = null;
  clearMessage();
}

function updateAccessFields() {
  const isFree = fields.accessType.value === "free";
  deliveryField.classList.remove("hidden");
  fields.price.disabled = isFree;
  if (isFree) fields.price.value = "0";
  else if (Number(fields.price.value) <= 0) fields.price.value = "15000";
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
    meta.textContent = formatCategory(product.category) + " · " + product.status.toUpperCase() + " · " + formatPrice(product);
    button.append(title, meta);
    button.addEventListener("click", () => selectProduct(product.id));
    list.append(button);
  }
}

async function loadProducts() {
  list.textContent = "Memuat produk...";
  const { data, error } = await supabase
    .from("products")
    .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, item_image_url, game_url, item_url, showcase_video_url, status, created_at")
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
  fields.gameUrl.value = product.game_url || "";
  fields.itemUrl.value = product.item_url || "";
  itemImageInput.value = "";
  uploadItemImageButton.disabled = false;
  itemImageUploadStatus.textContent = product.item_image_url ? "Foto item sudah tersedia. Unggah foto baru untuk menggantinya." : "Pilih foto item, lalu tekan Unggah foto item.";
  if (itemImageObjectUrl) URL.revokeObjectURL(itemImageObjectUrl);
  itemImageObjectUrl = null;
  if (product.item_image_url) {
    itemImagePreview.src = product.item_image_url;
    itemImagePreviewWrap.classList.remove("hidden");
  } else {
    itemImagePreview.removeAttribute("src");
    itemImagePreviewWrap.classList.add("hidden");
  }
  showcaseVideoInput.value = "";
  uploadShowcaseVideoButton.disabled = false;
  showcaseImagesInput.value=""; uploadShowcaseImagesButton.disabled=false; await loadShowcaseImages(id);
  showcaseVideoStatus.textContent = product.showcase_video_url
    ? "Video showcase sudah tersedia. Unggah video baru untuk menggantinya."
    : "Pilih video, lalu tekan Unggah video showcase.";
  showcaseVideoPreview.pause();
  if (product.showcase_video_url) {
    showcaseVideoPreview.src = product.showcase_video_url;
    showcaseVideoPreviewWrap.classList.remove("hidden");
  } else {
    showcaseVideoPreview.removeAttribute("src");
    showcaseVideoPreview.load();
    showcaseVideoPreviewWrap.classList.add("hidden");
  }
  deliveryInput.value = "";
  document.getElementById("formTitle").textContent = "Edit produk";
  saveButton.textContent = "Simpan perubahan";
  deleteButton.classList.remove("hidden");
  deleteButton.disabled = false;
  updateAccessFields();
  renderList();
  uploadFileButton.disabled = false;
  productFileInput.value = "";
  fileUploadStatus.textContent = "Produk dipilih. Kamu bisa mengunggah satu file .lua atau .zip.";
  uploadCoverButton.disabled = false;
  coverFileInput.value = "";
  coverUploadStatus.textContent = "Pilih foto dari galeri atau folder perangkat, lalu tekan Unggah cover.";
  if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
  coverObjectUrl = null;
  if (fields.coverUrl.value) {
    coverPreview.src = fields.coverUrl.value;
    coverPreviewWrap.classList.remove("hidden");
  } else {
    coverPreview.removeAttribute("src");
    coverPreviewWrap.classList.add("hidden");
  }

  {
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
  const gameUrl = fields.gameUrl.value.trim();
  const itemUrl = fields.itemUrl.value.trim();

  if (!title || !slug) return "Nama produk dan slug wajib diisi.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.";
  if (fields.accessType.value === "premium" && (!Number.isInteger(price) || price <= 0)) return "Harga produk Paid harus lebih dari 0.";
  if (fields.accessType.value === "free" && price !== 0) return "Produk gratis harus memiliki harga 0.";
  if (cover) {
    try {
      if (new URL(cover).protocol !== "https:") return "URL cover harus menggunakan HTTPS.";
    } catch {
      return "URL cover tidak valid.";
    }
  }
  if (fields.status.value === "published" && !deliveryInput.value.trim()) {
    return "Isi konten produk sebelum memublikasikannya.";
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
    item_image_url: products.find(item => item.id === selectedId)?.item_image_url || null,
    game_url: fields.gameUrl.value.trim() || null,
    item_url: fields.itemUrl.value.trim() || null,
    status: fields.status.value
  };

  try {
    let savedProduct;
    if (selectedId) {
      const { data, error } = await supabase
        .from("products")
        .update(payload)
        .eq("id", selectedId)
        .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, item_image_url, game_url, item_url, showcase_video_url, status, created_at")
        .single();
      if (error) throw error;
      savedProduct = data;
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("products")
        .insert({ ...payload, created_by: user?.id || null })
        .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, item_image_url, game_url, item_url, showcase_video_url, status, created_at")
        .single();
      if (error) throw error;
      savedProduct = data;
      selectedId = data.id;
    }

    if (deliveryInput.value.trim()) {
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


async function deleteSelectedProduct() {
  if (!selectedId) return;
  const product = products.find((item) => item.id === selectedId);
  if (!product) return;

  const confirmed = window.confirm(
    'Hapus produk "' + product.title + '" secara permanen? Konten dan akses produk terkait juga akan ikut terhapus. Tindakan ini tidak bisa dibatalkan.'
  );
  if (!confirmed) return;

  deleteButton.disabled = true;
  saveButton.disabled = true;
  deleteButton.textContent = "Menghapus...";
  try {
    // Delete the database row first. Orders intentionally restrict deletion
    // so that purchase history is not silently erased.
    const { data, error } = await supabase
      .from("products")
      .delete()
      .eq("id", selectedId)
      .select("id")
      .single();
    if (error) throw error;
    if (!data) throw new Error("Produk tidak ditemukan atau tidak memiliki izin untuk dihapus.");

    // Product content and entitlements are removed by their database
    // foreign-key cascade. Remove its private storage files as well.
    let cleanupWarning = "";
    const { data: storedFiles, error: listError } = await supabase.storage
      .from(PRODUCT_FILES_BUCKET)
      .list(selectedId, { limit: 100 });
    if (listError) {
      console.warn("Product deleted, but storage listing failed:", listError);
      cleanupWarning = " File penyimpanannya belum berhasil dibersihkan: " + listError.message;
    } else {
      const paths = (storedFiles || [])
        .filter((item) => item.name && !item.name.startsWith("."))
        .map((item) => selectedId + "/" + item.name);
      if (paths.length) {
        const { error: removeError } = await supabase.storage
          .from(PRODUCT_FILES_BUCKET)
          .remove(paths);
        if (removeError) {
          console.warn("Product deleted, but storage cleanup failed:", removeError);
          cleanupWarning = " File penyimpanannya belum berhasil dibersihkan: " + removeError.message;
        }
      }
    }

    resetForm();
    await loadProducts();
    showMessage(
      cleanupWarning ? "Produk terhapus." + cleanupWarning : "Produk berhasil dihapus.",
      cleanupWarning ? "error" : "success"
    );
  } catch (error) {
    console.error("Delete product failed:", error);
    const message = error.message || "Kesalahan tidak diketahui";
    if (/foreign key|violates.*constraint|still referenced/i.test(message)) {
      showMessage("Produk tidak bisa dihapus karena sudah memiliki riwayat pesanan. Ubah statusnya menjadi Archived agar tidak tampil di katalog, tetapi riwayat pembeli tetap aman.", "error");
    } else {
      showMessage("Gagal menghapus produk: " + message, "error");
    }
  } finally {
    deleteButton.disabled = !selectedId;
    deleteButton.textContent = "Hapus produk";
    saveButton.disabled = false;
  }
}


async function uploadProductFile() {
  if (!selectedId) {
    fileUploadStatus.textContent = "Simpan atau pilih produk terlebih dahulu.";
    return;
  }
  const file = productFileInput.files?.[0];
  if (!file) {
    fileUploadStatus.textContent = "Pilih file .lua atau .zip terlebih dahulu.";
    return;
  }
  const extension = file.name.toLowerCase().split(".").pop();
  if (!["lua", "zip"].includes(extension)) {
    fileUploadStatus.textContent = "Format file harus .lua atau .zip.";
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    fileUploadStatus.textContent = "Ukuran maksimal file adalah 25 MB.";
    return;
  }

  uploadFileButton.disabled = true;
  fileUploadStatus.textContent = "Mengunggah file privat...";
  try {
    const folder = selectedId;
    const { data: existing, error: listError } = await supabase.storage
      .from(PRODUCT_FILES_BUCKET)
      .list(folder, { limit: 100 });
    if (listError) throw listError;
    if (existing?.length) {
      const oldPaths = existing.filter(item => item.name && !item.name.startsWith("."))
        .map(item => folder + "/" + item.name);
      if (oldPaths.length) {
        const { error: removeError } = await supabase.storage
          .from(PRODUCT_FILES_BUCKET).remove(oldPaths);
        if (removeError) throw removeError;
      }
    }

    const path = folder + "/package." + extension;
    const { error: uploadError } = await supabase.storage
      .from(PRODUCT_FILES_BUCKET)
      .upload(path, file, {
        upsert: true,
        contentType: extension === "lua" ? "text/plain" : "application/zip",
        cacheControl: "0"
      });
    if (uploadError) throw uploadError;
    productFileInput.value = "";
    fileUploadStatus.textContent = "Berhasil diunggah: " + file.name + ". File hanya tersedia untuk akun yang berhak.";
  } catch (error) {
    console.error("Product file upload failed:", error);
    fileUploadStatus.textContent = "Upload gagal: " + (error.message || "Kesalahan tidak diketahui");
  } finally {
    uploadFileButton.disabled = !selectedId;
  }
}


function handleCoverSelection() {
  const file = coverFileInput.files?.[0];
  if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
  coverObjectUrl = null;
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    coverFileInput.value = "";
    coverUploadStatus.textContent = "Format gambar harus JPG, PNG, atau WebP.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    coverFileInput.value = "";
    coverUploadStatus.textContent = "Ukuran gambar maksimal 5 MB.";
    return;
  }
  coverObjectUrl = URL.createObjectURL(file);
  coverPreview.src = coverObjectUrl;
  coverPreviewWrap.classList.remove("hidden");
  coverUploadStatus.textContent = "Preview siap. Tekan Unggah cover untuk menyimpan ke M61 Hub.";
}

async function uploadProductCover() {
  if (!selectedId) {
    coverUploadStatus.textContent = "Simpan atau pilih produk terlebih dahulu.";
    return;
  }
  const file = coverFileInput.files?.[0];
  if (!file) {
    coverUploadStatus.textContent = "Pilih foto atau screenshot terlebih dahulu.";
    return;
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    coverUploadStatus.textContent = "Gunakan JPG, PNG, atau WebP maksimal 5 MB.";
    return;
  }
  uploadCoverButton.disabled = true;
  coverUploadStatus.textContent = "Mengunggah cover...";
  try {
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = selectedId + "/cover." + extension;
    const { data: oldFiles, error: listError } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).list(selectedId, { limit: 20 });
    if (listError) throw listError;
    const oldPaths = (oldFiles || []).filter(item => /^cover\.(jpg|png|webp)$/i.test(item.name))
      .map(item => selectedId + "/" + item.name);
    if (oldPaths.length) {
      const { error: removeError } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).remove(oldPaths);
      if (removeError) throw removeError;
    }
    const { error: uploadError } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).upload(path, file, {
      upsert: true, contentType: file.type, cacheControl: "3600"
    });
    if (uploadError) throw uploadError;
    const { data: publicData } = supabase.storage.from(PRODUCT_COVERS_BUCKET).getPublicUrl(path);
    const publicUrl = publicData?.publicUrl;
    if (!publicUrl) throw new Error("URL cover gagal dibuat.");
    fields.coverUrl.value = publicUrl;
    const { error: updateError } = await supabase.from("products").update({ cover_url: publicUrl }).eq("id", selectedId);
    if (updateError) throw updateError;
    await loadProducts();
    coverFileInput.value = "";
    coverUploadStatus.textContent = "Cover berhasil diunggah dan disimpan.";
    showMessage("Cover produk berhasil diperbarui.", "success");
  } catch (error) {
    console.error("Product cover upload failed:", error);
    coverUploadStatus.textContent = "Upload cover gagal: " + (error.message || "Kesalahan tidak diketahui");
  } finally {
    uploadCoverButton.disabled = !selectedId;
  }
}


function handleItemImageSelection() {
  const file = itemImageInput.files?.[0];
  if (itemImageObjectUrl) URL.revokeObjectURL(itemImageObjectUrl);
  itemImageObjectUrl = null;
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    itemImageInput.value = "";
    itemImageUploadStatus.textContent = "Gunakan JPG, PNG, atau WebP maksimal 5 MB.";
    return;
  }
  itemImageObjectUrl = URL.createObjectURL(file);
  itemImagePreview.src = itemImageObjectUrl;
  itemImagePreviewWrap.classList.remove("hidden");
  itemImageUploadStatus.textContent = "Preview siap. Tekan Unggah foto item.";
}

async function uploadProductItemImage() {
  if (!selectedId) { itemImageUploadStatus.textContent = "Simpan atau pilih produk terlebih dahulu."; return; }
  const file = itemImageInput.files?.[0];
  if (!file) { itemImageUploadStatus.textContent = "Pilih foto item terlebih dahulu."; return; }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    itemImageUploadStatus.textContent = "Gunakan JPG, PNG, atau WebP maksimal 5 MB."; return;
  }
  uploadItemImageButton.disabled = true;
  itemImageUploadStatus.textContent = "Mengunggah foto item...";
  try {
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = selectedId + "/item." + ext;
    const { data: oldFiles, error: listError } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).list(selectedId, { limit: 30 });
    if (listError) throw listError;
    const oldPaths = (oldFiles || []).filter(item => /^item\.(jpg|png|webp)$/i.test(item.name)).map(item => selectedId + "/" + item.name);
    if (oldPaths.length) {
      const { error } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).remove(oldPaths);
      if (error) throw error;
    }
    const { error: uploadError } = await supabase.storage.from(PRODUCT_COVERS_BUCKET).upload(path, file, {
      upsert: true, contentType: file.type, cacheControl: "3600"
    });
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from(PRODUCT_COVERS_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) throw new Error("URL foto item gagal dibuat.");
    const { error: updateError } = await supabase.from("products").update({ item_image_url: data.publicUrl }).eq("id", selectedId);
    if (updateError) throw updateError;
    itemImagePreview.src = data.publicUrl;
    itemImagePreviewWrap.classList.remove("hidden");
    itemImageInput.value = "";
    itemImageUploadStatus.textContent = "Foto item berhasil diunggah dan disimpan.";
    showMessage("Foto item produk berhasil diperbarui.", "success");
    await loadProducts();
  } catch (error) {
    console.error("Item image upload failed:", error);
    itemImageUploadStatus.textContent = "Upload foto item gagal: " + (error.message || "Kesalahan tidak diketahui");
  } finally {
    uploadItemImageButton.disabled = !selectedId;
  }
}

async function loadShowcaseImages(productId){
 showcaseImageGallery.replaceChildren();
 const {data,error}=await supabase.from("product_showcase_images").select("id,image_url,sort_order").eq("product_id",productId).order("sort_order").order("created_at");
 if(error){showcaseImagesStatus.textContent="Galeri gagal dimuat: "+error.message;return;}
 showcaseImagesStatus.textContent=data?.length?data.length+" foto tersimpan.":"Belum ada foto showcase.";
 for(const item of data||[]){
  const card=document.createElement("div");card.style.cssText="border:1px solid var(--line);border-radius:9px;padding:6px;background:#090e19";
  const img=document.createElement("img");img.src=item.image_url;img.alt="Foto showcase";img.loading="lazy";img.style.cssText="width:100%;height:100px;object-fit:cover;border-radius:6px";
  const del=document.createElement("button");del.type="button";del.className="btn danger";del.textContent="Hapus";del.style.cssText="width:100%;margin-top:6px";
  del.onclick=async()=>{if(!confirm("Hapus foto showcase ini?"))return;del.disabled=true;const {error}=await supabase.from("product_showcase_images").delete().eq("id",item.id);if(error){showcaseImagesStatus.textContent=error.message;del.disabled=false;return;}const path=item.image_url.split("/m61-product-showcases/")[1]?.split("?")[0];if(path)await supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).remove([decodeURIComponent(path)]);await loadShowcaseImages(productId);};
  card.append(img,del);showcaseImageGallery.append(card);
 }
}
async function uploadProductShowcaseImages(){
 if(!selectedId){showcaseImagesStatus.textContent="Simpan atau pilih produk dahulu.";return;}
 const files=[...(showcaseImagesInput.files||[])];if(!files.length){showcaseImagesStatus.textContent="Pilih foto terlebih dahulu.";return;}
 if(files.some(f=>!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>5*1024*1024)){showcaseImagesStatus.textContent="Gunakan JPG, PNG, WebP maksimal 5 MB per foto.";return;}
 uploadShowcaseImagesButton.disabled=true;let done=0;
 try{
  const {data:old,error}=await supabase.from("product_showcase_images").select("id").eq("product_id",selectedId);if(error)throw error;
  if((old?.length||0)+files.length>20)throw new Error("Maksimal 20 foto showcase per produk.");
  for(const file of files){
   showcaseImagesStatus.textContent="Mengunggah "+(done+1)+" dari "+files.length+"...";
   const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg",path=selectedId+"/images/"+crypto.randomUUID()+"."+ext;
   const {error:upErr}=await supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).upload(path,file,{contentType:file.type,cacheControl:"3600"});if(upErr)throw upErr;
   const {data:urlData}=supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).getPublicUrl(path);
   const {error:dbErr}=await supabase.from("product_showcase_images").insert({product_id:selectedId,image_url:urlData.publicUrl,sort_order:(old?.length||0)+done});
   if(dbErr){await supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).remove([path]);throw dbErr;}done++;
  }
  showcaseImagesInput.value="";await loadShowcaseImages(selectedId);showcaseImagesStatus.textContent=done+" foto berhasil diunggah.";showMessage(done+" foto showcase berhasil ditambahkan.");
 }catch(e){showcaseImagesStatus.textContent="Upload gagal setelah "+done+" foto: "+e.message;}
 finally{uploadShowcaseImagesButton.disabled=!selectedId;}
}

function handleShowcaseVideoSelection() {
  const file = showcaseVideoInput.files?.[0];
  if (showcaseVideoObjectUrl) URL.revokeObjectURL(showcaseVideoObjectUrl);
  showcaseVideoObjectUrl = null;
  if (!file) return;
  if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) {
    showcaseVideoInput.value = "";
    showcaseVideoStatus.textContent = "Format video harus MP4, WebM, atau MOV.";
    return;
  }
  if (file.size > 50 * 1024 * 1024) {
    showcaseVideoInput.value = "";
    showcaseVideoStatus.textContent = "Ukuran video maksimal 50 MB.";
    return;
  }
  showcaseVideoObjectUrl = URL.createObjectURL(file);
  showcaseVideoPreview.src = showcaseVideoObjectUrl;
  showcaseVideoPreviewWrap.classList.remove("hidden");
  showcaseVideoStatus.textContent = "Preview siap. Tekan Unggah video showcase.";
}

async function uploadShowcaseVideo() {
  if (!selectedId) {
    showcaseVideoStatus.textContent = "Simpan atau pilih produk terlebih dahulu.";
    return;
  }
  const file = showcaseVideoInput.files?.[0];
  if (!file) {
    showcaseVideoStatus.textContent = "Pilih video showcase terlebih dahulu.";
    return;
  }
  const allowed = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov"
  };
  const extension = allowed[file.type];
  if (!extension || file.size > 50 * 1024 * 1024) {
    showcaseVideoStatus.textContent = "Gunakan MP4, WebM, atau MOV maksimal 50 MB.";
    return;
  }
  uploadShowcaseVideoButton.disabled = true;
  showcaseVideoStatus.textContent = "Mengunggah video showcase...";
  try {
    const path = selectedId + "/showcase." + extension;
    const { data: existing, error: listError } = await supabase.storage
      .from(PRODUCT_SHOWCASE_BUCKET).list(selectedId, { limit: 20 });
    if (listError) throw listError;
    const oldPaths = (existing || []).filter(item => /^showcase\.(mp4|webm|mov)$/i.test(item.name))
      .map(item => selectedId + "/" + item.name);
    if (oldPaths.length) {
      const { error: removeError } = await supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).remove(oldPaths);
      if (removeError) throw removeError;
    }
    const { error: uploadError } = await supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).upload(path, file, {
      upsert: true, contentType: file.type, cacheControl: "3600"
    });
    if (uploadError) throw uploadError;
    const { data: publicData } = supabase.storage.from(PRODUCT_SHOWCASE_BUCKET).getPublicUrl(path);
    const publicUrl = publicData?.publicUrl;
    if (!publicUrl) throw new Error("URL video gagal dibuat.");
    const { error: updateError } = await supabase.from("products")
      .update({ showcase_video_url: publicUrl }).eq("id", selectedId);
    if (updateError) throw updateError;
    showcaseVideoPreview.pause();
    showcaseVideoPreview.src = publicUrl;
    showcaseVideoPreview.load();
    showcaseVideoPreviewWrap.classList.remove("hidden");
    showcaseVideoInput.value = "";
    showcaseVideoStatus.textContent = "Video showcase berhasil diunggah dan disimpan.";
    showMessage("Video showcase produk berhasil diperbarui.", "success");
    await loadProducts();
  } catch (error) {
    console.error("Showcase video upload failed:", error);
    showcaseVideoStatus.textContent = "Upload video gagal: " + (error.message || "Kesalahan tidak diketahui");
  } finally {
    uploadShowcaseVideoButton.disabled = !selectedId;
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

  try {
    await loadUsers();
  } catch (usersError) {
    console.error("Load registered users failed:", usersError);
    usersMessage.textContent = "Daftar akun gagal dimuat. Jalankan database/user-registry-and-file-access.sql. " + usersError.message;
  }
}

fields.title.addEventListener("input", () => {
  if (!slugManuallyEdited && !selectedId) fields.slug.value = slugify(fields.title.value);
});
fields.slug.addEventListener("input", () => { slugManuallyEdited = true; });
fields.accessType.addEventListener("change", updateAccessFields);
form.addEventListener("submit", saveProduct);
uploadFileButton.addEventListener("click", uploadProductFile);
coverFileInput.addEventListener("change", handleCoverSelection);
uploadCoverButton.addEventListener("click", uploadProductCover);
itemImageInput.addEventListener("change", handleItemImageSelection);
uploadItemImageButton.addEventListener("click", uploadProductItemImage);
showcaseVideoInput.addEventListener("change", handleShowcaseVideoSelection);
uploadShowcaseImagesButton.addEventListener("click",uploadProductShowcaseImages);
uploadShowcaseVideoButton.addEventListener("click", uploadShowcaseVideo);
deleteButton.addEventListener("click", deleteSelectedProduct);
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


const usersList = document.getElementById("usersList");
const usersMessage = document.getElementById("usersMessage");

const issuesList = document.getElementById("issuesList");
const issuesMessage = document.getElementById("issuesMessage");
const reviewsAdminList = document.getElementById("reviewsAdminList");
const reviewsAdminMessage = document.getElementById("reviewsAdminMessage");
let issueReports = [];
let adminReviews = [];

function adminDate(value) {
  return value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

async function loadIssueReports() {
  issuesMessage.textContent = "Memuat laporan...";
  const { data, error } = await supabase
    .from("issue_reports")
    .select("id,user_email,category,title,description,status,admin_reply,created_at,products(title)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  issueReports = data || [];
  renderIssueReports();
}

function renderIssueReports() {
  issuesList.replaceChildren();
  issuesMessage.textContent = issueReports.length + " laporan ditemukan.";
  if (!issueReports.length) {
    issuesMessage.textContent = "Belum ada laporan bug atau error.";
    return;
  }
  for (const report of issueReports) {
    const card = document.createElement("article");
    card.className = "order-card";
    const title = document.createElement("strong");
    title.textContent = report.title;
    const meta = document.createElement("div");
    meta.className = "order-meta";
    meta.textContent = (report.products?.title || "Produk dihapus") + " · " + report.category + " · " + report.user_email + " · " + adminDate(report.created_at);
    const description = document.createElement("p");
    description.className = "muted";
    description.textContent = report.description;
    const status = document.createElement("select");
    status.className = "btn";
    for (const value of ["open","in_progress","resolved"]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value === "open" ? "Belum ditangani" : value === "in_progress" ? "Sedang diperiksa" : "Selesai";
      status.append(option);
    }
    status.value = report.status;
    const reply = document.createElement("textarea");
    reply.className = "feedback-admin-reply";
    reply.value = report.admin_reply || "";
    reply.placeholder = "Balasan untuk pengguna...";
    reply.maxLength = 2000;
    reply.style.cssText = "width:100%;min-height:75px;padding:10px;border:1px solid #303b53;border-radius:8px;background:#090e19;color:#f4f6ff";
    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn primary";
    save.textContent = "Simpan balasan / status";
    save.addEventListener("click", async () => {
      save.disabled = true;
      const { error } = await supabase.from("issue_reports").update({
        status: status.value,
        admin_reply: reply.value.trim() || null,
        replied_at: reply.value.trim() ? new Date().toISOString() : null
      }).eq("id", report.id);
      if (error) {
        showMessage("Gagal memperbarui laporan: " + error.message, "error");
        save.disabled = false;
        return;
      }
      showMessage("Laporan berhasil diperbarui.", "success");
      await loadIssueReports();
    });
    card.append(title,meta,description,status,reply,save);
    issuesList.append(card);
  }
}

async function loadAdminReviews() {
  reviewsAdminMessage.textContent = "Memuat review...";
  const { data, error } = await supabase
    .from("product_reviews")
    .select("id,rating,comment,admin_reply,created_at,products(title)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  adminReviews = data || [];
  renderAdminReviews();
}

function renderAdminReviews() {
  reviewsAdminList.replaceChildren();
  reviewsAdminMessage.textContent = adminReviews.length + " review ditemukan.";
  if (!adminReviews.length) {
    reviewsAdminMessage.textContent = "Belum ada review pembeli.";
    return;
  }
  for (const review of adminReviews) {
    const card = document.createElement("article");
    card.className = "order-card";
    const title = document.createElement("strong");
    title.textContent = review.products?.title || "Produk dihapus";
    const stars = document.createElement("div");
    stars.style.cssText = "color:#ffc85a;font-size:18px";
    stars.textContent = "★".repeat(review.rating) + "☆".repeat(5-review.rating);
    const comment = document.createElement("p");
    comment.className = "muted";
    comment.textContent = review.comment || "Tanpa komentar.";
    const reply = document.createElement("textarea");
    reply.value = review.admin_reply || "";
    reply.maxLength = 2000;
    reply.placeholder = "Balasan admin yang akan terlihat publik...";
    reply.style.cssText = "width:100%;min-height:75px;padding:10px;border:1px solid #303b53;border-radius:8px;background:#090e19;color:#f4f6ff";
    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn primary";
    save.textContent = "Simpan balasan";
    save.addEventListener("click", async () => {
      save.disabled = true;
      const value = reply.value.trim();
      const { error } = await supabase.from("product_reviews").update({
        admin_reply: value || null,
        replied_at: value ? new Date().toISOString() : null
      }).eq("id", review.id);
      if (error) {
        showMessage("Gagal menyimpan balasan review: " + error.message, "error");
        save.disabled = false;
        return;
      }
      showMessage("Balasan review berhasil disimpan.", "success");
      await loadAdminReviews();
    });
    card.append(title,stars,comment,reply,save);
    reviewsAdminList.append(card);
  }
}

const userSearch = document.getElementById("userSearch");
let registeredUsers = [];

function formatUserDate(value) {
  if (!value) return "Tanggal tidak tersedia";
  return new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function renderUsers() {
  const term = userSearch.value.trim().toLowerCase();
  const filtered = registeredUsers.filter(user =>
    ((user.email || "") + " " + (user.display_name || "") + " " + (user.whatsapp || "")).toLowerCase().includes(term)
  );
  usersList.replaceChildren();
  if (!filtered.length) {
    usersMessage.textContent = term ? "Tidak ada akun dengan email tersebut." : "Belum ada akun yang tercatat.";
    return;
  }
  usersMessage.textContent = filtered.length + " dari " + registeredUsers.length + " akun ditampilkan.";
  for (const user of filtered) {
    const card = document.createElement("article");
    card.className = "order-card";
    const email = document.createElement("strong");
    email.textContent = user.email || "Email tidak tersedia";
    const role = document.createElement("div");
    role.className = "order-meta";
    role.textContent = "Peran: " + (user.role || "user").toUpperCase();
    const created = document.createElement("div");
    created.className = "order-meta";
    created.textContent = "Terdaftar: " + formatUserDate(user.created_at);
    const customerName = document.createElement("div");
    customerName.className = "order-meta";
    customerName.textContent = "Nama: " + (user.display_name || "Belum diatur");
    const whatsapp = document.createElement("div");
    whatsapp.className = "order-meta";
    whatsapp.textContent = "WhatsApp: " + (user.whatsapp || "Belum diatur");
    card.append(email, customerName, whatsapp, role, created);
    usersList.append(card);
  }
}

async function loadUsers() {
  usersMessage.textContent = "Memuat daftar akun...";
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,role,created_at,display_name,whatsapp")
    .order("created_at", { ascending: false });
  if (error) throw error;
  registeredUsers = data || [];
  renderUsers();
}

const ordersList = document.getElementById("ordersList");
const PAYMENT_PROOF_BUCKET = "m61-payment-proofs";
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

  const pendingOrders = filtered.filter(order => order.status === "pending");
  const approvedOrders = filtered.filter(order => order.status === "approved");
  const rejectedOrders = filtered.filter(order => order.status === "rejected");

  ordersMessage.textContent = term
    ? filtered.length + " pesanan cocok dengan pencarian."
    : pendingOrders.length + " menunggu tindakan · " + approvedOrders.length + " diberi akses · " + rejectedOrders.length + " ditolak.";

  const pendingSection = document.createElement("section");
  pendingSection.style.cssText = "display:grid;gap:10px";
  const pendingHeading = document.createElement("div");
  pendingHeading.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px";
  const pendingTitle = document.createElement("strong");
  pendingTitle.textContent = "Perlu tindakan · " + pendingOrders.length;
  pendingHeading.append(pendingTitle);
  pendingSection.append(pendingHeading);

  const makeCompletedSection = (label, list, defaultOpen = false) => {
    const details = document.createElement("details");
    details.open = defaultOpen;
    details.style.cssText = "border:1px solid #303b53;border-radius:10px;padding:10px 12px;background:#0b1120";
    const summary = document.createElement("summary");
    summary.style.cssText = "cursor:pointer;font-weight:700;user-select:none;padding:3px 0";
    summary.textContent = label + " · " + list.length + " (klik untuk " + (defaultOpen ? "menutup" : "melihat") + ")";
    details.append(summary);
    const content = document.createElement("div");
    content.style.cssText = "display:grid;gap:10px;margin-top:12px";
    details.append(content);
    return {details, content};
  };

  const approvedSection = makeCompletedSection("Sudah diberi akses", approvedOrders);
  const rejectedSection = makeCompletedSection("Pesanan ditolak", rejectedOrders);

  const groups = new Map();
  for (const order of pendingOrders) {
    if (order.cart_group_id) {
      if (!groups.has(order.cart_group_id)) groups.set(order.cart_group_id, []);
      groups.get(order.cart_group_id).push(order);
    }
  }
  for (const [groupId, groupOrders] of groups) {
    if (groupOrders.length < 2) continue;
    const groupCard = document.createElement("article");
    groupCard.className = "order-card";
    const heading = document.createElement("strong");
    heading.textContent = "Checkout Keranjang · " + groupOrders.length + " produk";
    const meta = document.createElement("div");
    meta.className = "order-meta";
    meta.textContent = "Group ID: " + groupId + " · " + groupOrders[0].buyer_email;
    const total = groupOrders.reduce((sum, item) => sum + Number(item.amount_idr || 0), 0);
    const totalLine = document.createElement("div");
    totalLine.className = "order-meta";
    totalLine.textContent = "Total: " + formatPrice({access_type:"premium",price_idr:total});
    const duration = document.createElement("input");
    duration.type = "number";
    duration.min = "1";
    duration.max = "525600";
    duration.step = "1";
    duration.value = "60";
    duration.setAttribute("aria-label", "Durasi akses semua produk dalam menit");
    duration.style.cssText = "display:block;width:180px;min-height:38px;margin-top:8px;padding:8px 10px;border:1px solid #303b53;border-radius:8px;background:#090e19;color:#f4f6ff";
    const approveGroup = document.createElement("button");
    approveGroup.type = "button";
    approveGroup.className = "btn primary";
    approveGroup.textContent = "Setujui seluruh checkout";
    approveGroup.addEventListener("click", () => reviewOrderGroup(groupId, "admin_approve_order_batch", approveGroup, duration.value));
    const rejectGroup = document.createElement("button");
    rejectGroup.type = "button";
    rejectGroup.className = "btn danger";
    rejectGroup.textContent = "Tolak seluruh checkout";
    rejectGroup.addEventListener("click", () => reviewOrderGroup(groupId, "admin_reject_order_batch", rejectGroup));
    const deleteGroup = document.createElement("button");
    deleteGroup.type = "button";
    deleteGroup.className = "btn danger";
    deleteGroup.textContent = "Hapus checkout";
    deleteGroup.addEventListener("click", () => deleteOrderGroup(groupOrders));
    groupCard.append(heading, meta, totalLine, duration, approveGroup, rejectGroup, deleteGroup);
    pendingSection.append(groupCard);
  }

  const appendOrderCard = (order, target) => {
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
    card.append(title, email, detail, status);
    if(order.payment_proof_url){
      const proofHeading=document.createElement("div");
      proofHeading.className="order-meta";
      proofHeading.textContent="Bukti pembayaran:";
      const proofLink=document.createElement("a");
      proofLink.href=order.payment_proof_url;
      proofLink.target="_blank";
      proofLink.rel="noopener noreferrer";
      proofLink.textContent="Buka foto bukti pembayaran";
      proofLink.className="btn";
      proofLink.style.width="fit-content";
      card.append(proofHeading,proofLink);
      const proofImage=document.createElement("img");
      proofImage.src=order.payment_proof_url;
      proofImage.alt="Bukti pembayaran "+(order.products?.title||"");
      proofImage.loading="lazy";
      proofImage.style.cssText="display:block;max-width:min(100%,360px);max-height:300px;object-fit:contain;border:1px solid #303b53;border-radius:10px;background:#090e19";
      card.append(proofImage);
    }else{
      const noProof=document.createElement("div");
      noProof.className="order-meta";
      noProof.textContent="Bukti pembayaran belum diunggah.";
      card.append(noProof);
    }

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "btn danger";
    deleteButton.textContent = "Hapus pesanan";
    deleteButton.style.marginTop = "8px";
    deleteButton.addEventListener("click", () => deleteOrderRecord(order));
    card.append(deleteButton);

    if (order.status === "pending") {
      const actions = document.createElement("div");
      actions.className = "order-actions";
      const durationWrap = document.createElement("label");
      durationWrap.className = "order-meta";
      durationWrap.textContent = "Durasi akses (menit)";
      const duration = document.createElement("input");
      duration.type = "number";
      duration.min = "1";
      duration.max = "525600";
      duration.step = "1";
      duration.value = "60";
      duration.inputMode = "numeric";
      duration.setAttribute("aria-label", "Durasi akses dalam menit");
      duration.style.cssText = "display:block;width:150px;min-height:38px;margin-top:5px;padding:8px 10px;border:1px solid #303b53;border-radius:8px;background:#090e19;color:#f4f6ff";
      const approve = document.createElement("button");
      approve.type = "button";
      approve.className = "btn primary";
      approve.textContent = "Berikan Akses";
      approve.addEventListener("click", () => reviewOrder(order.id, "admin_approve_order", approve, duration.value));
      const reject = document.createElement("button");
      reject.type = "button";
      reject.className = "btn danger";
      reject.textContent = "Tolak";
      reject.addEventListener("click", () => reviewOrder(order.id, "admin_reject_order", reject));
      actions.append(durationWrap, duration, approve, reject);
      card.append(actions);
    }
    target.append(card);
  };

  for (const order of pendingOrders) appendOrderCard(order, pendingSection);
  for (const order of approvedOrders) appendOrderCard(order, approvedSection.content);
  for (const order of rejectedOrders) appendOrderCard(order, rejectedSection.content);

  if (!pendingOrders.length) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "Tidak ada pesanan yang menunggu tindakan.";
    pendingSection.append(empty);
  }
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = term ? "Tidak ada pesanan untuk email tersebut." : "Belum ada pesanan.";
    pendingSection.append(empty);
  }

  ordersList.append(pendingSection, approvedSection.details, rejectedSection.details);
}

async function loadOrders() {
  ordersMessage.textContent = "Memuat pesanan...";
  const { data, error } = await supabase
    .from("orders")
    .select("id,user_id,product_id,buyer_email,amount_idr,status,created_at,cart_group_id,products(title)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const {data:proofs,error:proofError}=await supabase.from("payment_proofs").select("order_id,storage_path,uploaded_at");
  if(proofError)throw proofError;
  const proofMap=new Map((proofs||[]).map(proof=>[proof.order_id,proof]));
  orders=await Promise.all((data||[]).map(async order=>{
    const proof=proofMap.get(order.id);
    if(!proof?.storage_path)return order;
    const {data:signed,error:signedError}=await supabase.storage.from(PAYMENT_PROOF_BUCKET).createSignedUrl(proof.storage_path,3600);
    return {...order,payment_proof_url:signedError?null:signed?.signedUrl||null};
  }));
  renderOrders();
}

async function deleteOrderRecord(order) {
  const productName = order.products?.title || "pesanan";
  const warning = order.status === "approved"
    ? " Pesanan ini sudah disetujui; penghapusan hanya menghapus riwayat pesanan, akses yang sudah diberikan tidak otomatis dicabut."
    : "";
  if (!window.confirm("Hapus pesanan " + productName + " milik " + order.buyer_email + "?" + warning + " Tindakan ini tidak dapat dibatalkan.")) return;
  const { error } = await supabase.from("orders").delete().eq("id", order.id);
  if (error) {
    showMessage("Gagal menghapus pesanan: " + error.message, "error");
    return;
  }
  showMessage("Pesanan berhasil dihapus.", "success");
  await loadOrders();
}

async function deleteOrderGroup(groupOrders) {
  if (!groupOrders.length) return;
  const ids = groupOrders.map(order => order.id);
  const hasApproved = groupOrders.some(order => order.status === "approved");
  const warning = hasApproved
    ? " Checkout ini memiliki pesanan yang sudah disetujui; akses yang sudah diberikan tidak otomatis dicabut."
    : "";
  if (!window.confirm("Hapus seluruh " + ids.length + " pesanan dalam checkout ini?" + warning + " Tindakan ini tidak dapat dibatalkan.")) return;
  const { error } = await supabase.from("orders").delete().in("id", ids);
  if (error) {
    showMessage("Gagal menghapus checkout: " + error.message, "error");
    return;
  }
  showMessage("Seluruh pesanan dalam checkout berhasil dihapus.", "success");
  await loadOrders();
}

async function reviewOrderGroup(groupId, rpcName, button, durationValue) {
  const durationMinutes = Number(durationValue);
  if (rpcName === "admin_approve_order_batch" &&
      (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 525600)) {
    showMessage("Durasi akses harus 1 sampai 525.600 menit.", "error");
    return;
  }
  const approve = rpcName === "admin_approve_order_batch";
  if (!window.confirm(approve
    ? "Pembayaran untuk seluruh checkout ini sudah diverifikasi? Semua produk akan diberi akses selama " + durationMinutes + " menit."
    : "Tolak seluruh pesanan dalam checkout ini?")) return;
  button.disabled = true;
  const args = approve
    ? {p_cart_group_id: groupId, p_duration_minutes: durationMinutes}
    : {p_cart_group_id: groupId};
  const {data, error} = await supabase.rpc(rpcName, args);
  if (error) {
    showMessage("Gagal memproses checkout: " + error.message, "error");
    button.disabled = false;
    return;
  }
  showMessage(approve
    ? "Checkout disetujui. " + data + " produk mendapat akses."
    : "Checkout ditolak. " + data + " pesanan diperbarui.", "success");
  await loadOrders();
}

async function reviewOrder(orderId, rpcName, button, durationValue) {
  const durationMinutes = Number(durationValue);
  if (rpcName === "admin_approve_order" && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 525600)) {
    showMessage("Durasi akses harus 1 sampai 525.600 menit.", "error");
    return;
  }
  if (!window.confirm(rpcName === "admin_approve_order"
    ? "Pembayaran sudah diverifikasi? Akses akan aktif selama " + durationMinutes + " menit."
    : "Tolak pesanan ini?")) return;
  button.disabled = true;
  const args = rpcName === "admin_approve_order"
    ? { p_order_id: orderId, p_duration_minutes: durationMinutes }
    : { p_order_id: orderId };
  const { error } = await supabase.rpc(rpcName, args);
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

userSearch.addEventListener("input", renderUsers);
document.getElementById("reloadUsersButton").addEventListener("click", async () => {
  try { await loadUsers(); } catch (error) { usersMessage.textContent = "Gagal memuat akun: " + error.message; }
});


document.getElementById("reloadIssuesButton").addEventListener("click", async () => {
  try { await loadIssueReports(); } catch (error) { issuesMessage.textContent = "Gagal memuat laporan: " + error.message; }
});
document.getElementById("reloadReviewsButton").addEventListener("click", async () => {
  try { await loadAdminReviews(); } catch (error) { reviewsAdminMessage.textContent = "Gagal memuat review: " + error.message; }
});

orderSearch.addEventListener("input", renderOrders);
document.getElementById("reloadOrdersButton").addEventListener("click", async () => {
  try { await loadOrders(); } catch (error) { ordersMessage.textContent = "Gagal memuat pesanan: " + error.message; }
});

async function startAdminDataLiveUpdates(){
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user){console.warn("Admin data live: session unavailable",authError);return;}
  let refreshing=false;
  const refresh=async()=>{
    if(refreshing||document.visibilityState==="hidden")return;
    refreshing=true;
    try{
      const jobs=[["products",loadProducts],["users",loadUsers],["issues",loadIssueReports],["reviews",loadAdminReviews]];
      const results=await Promise.allSettled(jobs.map(([,fn])=>fn()));
      results.forEach((result,index)=>{if(result.status==="rejected")console.warn("Admin live refresh failed:",jobs[index][0],result.reason)});
    }finally{refreshing=false;}
  };
  const channel=supabase.channel("admin-data-live:"+user.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"products"},refresh)
    .on("postgres_changes",{event:"*",schema:"public",table:"profiles"},refresh)
    .on("postgres_changes",{event:"*",schema:"public",table:"issue_reports"},refresh)
    .on("postgres_changes",{event:"*",schema:"public",table:"product_reviews"},refresh)
    .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Admin data Realtime status:",status);if(status==="SUBSCRIBED")refresh()});
  const pollId=window.setInterval(refresh,10000);
  const onVisible=()=>{if(document.visibilityState==="visible")refresh()};
  document.addEventListener("visibilitychange",onVisible);
  window.addEventListener("beforeunload",()=>{window.clearInterval(pollId);document.removeEventListener("visibilitychange",onVisible);supabase.removeChannel(channel)});
  console.info("Admin data live updates initialized.",{intervalMs:10000});
}

async function startAdminOrderLiveUpdates(){
  if(!ordersList || document.querySelector(".dashboard-container")) return;
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError || !user){
    console.warn("Admin live orders: session unavailable",authError);
    return;
  }

  let reloading=false;
  let channelStatus="CONNECTING";
  const refresh=async()=>{
    if(reloading || document.visibilityState==="hidden") return;
    reloading=true;
    try{
      const {data,error}=await supabase
        .from("orders")
        .select("id,user_id,product_id,buyer_email,amount_idr,status,created_at,cart_group_id,products(title)")
        .order("created_at",{ascending:false});
      if(error) throw error;
      const {data:proofs,error:proofError}=await supabase.from("payment_proofs").select("order_id,storage_path,uploaded_at");
      if(proofError)throw proofError;
      const proofMap=new Map((proofs||[]).map(proof=>[proof.order_id,proof]));
      orders=await Promise.all((data||[]).map(async order=>{
        const proof=proofMap.get(order.id);
        if(!proof?.storage_path)return order;
        const {data:signed,error:signedError}=await supabase.storage.from(PAYMENT_PROOF_BUCKET).createSignedUrl(proof.storage_path,3600);
        return {...order,payment_proof_url:signedError?null:signed?.signedUrl||null};
      }));
      renderOrders();
      ordersMessage.textContent=(orders.length ? orders.length+" pesanan ditampilkan." : "Belum ada pesanan.")+" · Live aktif";
    }catch(error){
      console.error("Admin order auto-refresh failed:",error);
      ordersMessage.textContent="Auto-refresh gagal: "+(error.message||"Kesalahan jaringan")+". Coba tombol Muat ulang pesanan.";
    }finally{
      reloading=false;
    }
  };

  const channel=supabase.channel("admin-orders-live-v2:"+user.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"orders"},()=>refresh())
    .subscribe(status=>{
      channelStatus=status;
      if(status==="SUBSCRIBED") refresh();
      if(status==="CHANNEL_ERROR" || status==="TIMED_OUT"){
        console.warn("Admin orders Realtime status:",status);
      }
    });

  // Polling runs independently of Realtime so new orders still appear if
  // Postgres Changes is not enabled or the websocket connection drops.
  const pollId=window.setInterval(refresh,5000);
  const onVisible=()=>{if(document.visibilityState==="visible") refresh();};
  document.addEventListener("visibilitychange",onVisible);
  window.addEventListener("beforeunload",()=>{
    window.clearInterval(pollId);
    document.removeEventListener("visibilitychange",onVisible);
    supabase.removeChannel(channel);
  });
  console.info("Admin live order updates initialized.",{channelStatus,intervalMs:5000});
}

updateAccessFields();
initialize().then(async () => {
  if (ordersList && !document.querySelector(".dashboard-container")) {
    try {
      await loadOrders();
      await startAdminOrderLiveUpdates();
    } catch (error) {
      ordersMessage.textContent = "Gagal memuat pesanan: " + error.message;
      console.error("Admin order initialization failed:",error);
    }
    try { await loadIssueReports(); } catch (error) { issuesMessage.textContent = "Gagal memuat laporan: " + error.message; }
    try { await loadAdminReviews(); } catch (error) { reviewsAdminMessage.textContent = "Gagal memuat review: " + error.message; }
    try { await startAdminDataLiveUpdates(); } catch (error) { console.warn("Admin data live setup failed:",error); }
  }
});
