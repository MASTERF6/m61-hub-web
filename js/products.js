import { supabase } from "./supabase.js";

const grid = document.getElementById("productGrid");
const state = document.getElementById("catalogState");
const search = document.getElementById("search");
const typeFilter = document.getElementById("type");
const categoryFilter = document.getElementById("category");
const typeChips = [...document.querySelectorAll("[data-type-chip]")];
const recentlyViewedSection = document.getElementById("recentlyViewedSection");
const recentlyViewedGrid = document.getElementById("recentlyViewedGrid");
const RECENTLY_VIEWED_KEY = "m61hub_recently_viewed";
const RECENTLY_VIEWED_LIMIT = 8;

let products = [];
let chipType = "all";

const quickView = document.getElementById("quickView");
const quickViewClose = document.getElementById("quickViewClose");
const quickViewVisual = document.getElementById("quickViewVisual");
const quickViewMeta = document.getElementById("quickViewMeta");
const quickViewTitle = document.getElementById("quickViewTitle");
const quickViewShort = document.getElementById("quickViewShort");
const quickViewDescription = document.getElementById("quickViewDescription");
const quickViewPrice = document.getElementById("quickViewPrice");
const quickViewFullLink = document.getElementById("quickViewFullLink");
const quickViewStock = document.getElementById("quickViewStock");
const quickViewStockValue = document.getElementById("quickViewStockValue");
const quickViewStockNote = document.getElementById("quickViewStockNote");
const quickGallery = {images:[],index:0};
const ugcStockCache = new Map();
const UGC_STOCK_REFRESH_MS = 60000;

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

async function fetchUgcStock(itemUrl, force = false) {
  const assetId = getRobloxAssetId(itemUrl);
  if (!assetId) return { status: "unavailable", message: "Link item Roblox tidak dikenali." };

  const cached = ugcStockCache.get(assetId);
  if (!force && cached?.promise) return cached.promise;
  if (!force && cached?.checkedAt && Date.now() - cached.checkedAt < UGC_STOCK_REFRESH_MS) return cached;

  const promise = (async () => {
    try {
      // Gunakan Edge Function yang sama dengan halaman detail agar katalog tidak terkena CORS Roblox.
      const { data, error } = await supabase.functions.invoke("roblox-stock", {
        body: { itemId: assetId }
      });
      if (error) throw error;
      if (!data || data.ok !== true) {
        throw new Error(data?.error || "Data stok tidak tersedia.");
      }
      if (data.remaining === null || data.total === null ||
          !Number.isFinite(Number(data.remaining)) || !Number.isFinite(Number(data.total))) {
        const result = {
          status: "unavailable",
          message: "Roblox tidak menyediakan quantity untuk item ini.",
          checkedAt: Date.now()
        };
        ugcStockCache.set(assetId, result);
        return result;
      }
      const result = {
        status: "available",
        total: Number(data.total),
        remaining: Number(data.remaining),
        isOffSale: Boolean(data.isOffSale),
        checkedAt: data.checkedAt ? Date.parse(data.checkedAt) || Date.now() : Date.now()
      };
      result.change = recordStockChange(assetId, result.remaining, result.total, result.checkedAt);
      ugcStockCache.set(assetId, result);
      return result;
    } catch (error) {
      console.warn("Roblox UGC stock check failed:", assetId, error);
      const result = {
        status: "unavailable",
        message: "Data stok belum dapat dimuat. Coba perbarui beberapa saat lagi.",
        checkedAt: Date.now()
      };
      ugcStockCache.set(assetId, result);
      return result;
    }
  })();

  ugcStockCache.set(assetId, { status: "loading", promise });
  return promise;
}

function formatStockNumber(value) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function recordStockChange(assetId, remaining, total, checkedAt) {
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

function stockChangeLabel(change) {
  if (change === null) return "Perbandingan dimulai dari pemeriksaan ini";
  if (change > 0) return "↑ Stok bertambah " + formatStockNumber(change);
  if (change < 0) return "↓ Stok berkurang " + formatStockNumber(Math.abs(change));
  return "→ Stok tetap";
}

async function updateStockElement(itemUrl, valueElement, noteElement, container, compact = false) {
  if (!itemUrl) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  container.classList.add("loading");
  container.classList.remove("unavailable");
  valueElement.textContent = "Memuat stok...";
  noteElement.textContent = "Memeriksa data dari Roblox.";
  const result = await fetchUgcStock(itemUrl);
  if (!container.isConnected) return;
  container.classList.remove("loading", "unavailable", "in-stock", "low-stock", "sold-out", "off-sale");
  if (result.status !== "available") {
    container.classList.add("unavailable");
    valueElement.textContent = "Tidak tersedia";
    noteElement.textContent = result.message || "Roblox tidak menyediakan data stok.";
    return;
  }

  let stockLabel = "STOK TERSEDIA";
  if (result.remaining <= 0) {
    stockLabel = "STOK HABIS";
    container.classList.add("sold-out");
  } else if (result.isOffSale) {
    stockLabel = "OFF-SALE";
    container.classList.add("off-sale");
  } else if (result.remaining <= Math.max(10, Math.ceil(result.total * 0.05))) {
    stockLabel = "STOK MENIPIS";
    container.classList.add("low-stock");
  } else {
    container.classList.add("in-stock");
  }
  valueElement.textContent = formatStockNumber(result.remaining) + " / " + formatStockNumber(result.total);
  noteElement.textContent = stockLabel + " · " + stockChangeLabel(result.change) + " · Diperbarui " +
    new Date(result.checkedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}


function recordRecentlyViewed(product) {
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_KEY) || "[]"); } catch {}
  ids = [product.id, ...ids.filter(id => id !== product.id)].slice(0, RECENTLY_VIEWED_LIMIT);
  try { localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(ids)); } catch {}
  renderRecentlyViewed();
}

function renderRecentlyViewed() {
  if (!recentlyViewedSection || !recentlyViewedGrid) return;
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_KEY) || "[]"); } catch {}
  const recent = ids.map(id => products.find(product => product.id === id)).filter(Boolean);
  recentlyViewedGrid.replaceChildren(...recent.map(createProductCard));
  recentlyViewedSection.hidden = recent.length === 0;
}

document.getElementById("clearRecentlyViewed")?.addEventListener("click", () => {
  try { localStorage.removeItem(RECENTLY_VIEWED_KEY); } catch {}
  renderRecentlyViewed();
});

function openQuickView(product) {
  recordRecentlyViewed(product);
  quickViewMeta.textContent = formatCategory(product.category) + " · " +
    (product.access_type === "free" ? "Free access" : "Paid access");
  quickViewTitle.textContent = product.title || "Produk M61 Hub";
  quickViewShort.textContent = product.short_description || "";
  quickViewDescription.textContent = product.description || product.short_description || "Belum ada deskripsi untuk produk ini.";
  const descriptionDetails = quickViewDescription.closest("details");
  descriptionDetails.open = false;
  descriptionDetails.hidden = !product.description || product.description === product.short_description;
  const quickViewLinks = document.getElementById("quickViewLinks");
  quickViewLinks.replaceChildren();
  for (const [label, url] of [["Buka Game", product.game_url], ["Lihat Item", product.item_url]]) {
    if (!url) continue;
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    link.className = "quick-view-extra-link";
    quickViewLinks.append(link);
  }
  const showcase = document.getElementById("quickViewShowcase");
  const showcaseVideo = document.getElementById("quickViewShowcaseVideo");
  if (product.showcase_video_url) {
    showcase.hidden = false;
    showcaseVideo.src = product.showcase_video_url;
    showcaseVideo.load();
  } else {
    showcase.hidden = true;
    showcaseVideo.pause();
    showcaseVideo.removeAttribute("src");
    showcaseVideo.load();
  }
  quickViewPrice.textContent = formatPrice(product);
  quickViewPrice.className = "quick-view-price " + (product.access_type === "free" ? "free" : "premium");
  quickViewFullLink.href = "./product.html?slug=" + encodeURIComponent(product.slug);
  updateStockElement(
    product.item_url,
    quickViewStockValue,
    quickViewStockNote,
    quickViewStock
  );
  quickViewVisual.replaceChildren();
  const coverUrl = safeCoverUrl(product.cover_url || product.item_image_url);
  if (coverUrl) {
    const image = document.createElement("img");
    image.src = coverUrl;
    image.alt = "Gambar " + (product.title || "produk");
    image.referrerPolicy = "no-referrer";
    quickViewVisual.append(image);
  } else {
    const mark = document.createElement("span");
    mark.className = "quick-view-mark";
    mark.textContent = "M61";
    quickViewVisual.append(mark);
  }
  quickView.hidden = false;
  quickView.setAttribute("aria-hidden", "false");
  loadQuickViewGallery(product);
  document.body.style.overflow = "hidden";
  quickViewClose.focus();
}

async function loadQuickViewGallery(product){
 const section=document.getElementById("quickViewImageGallery"),img=document.getElementById("quickViewGalleryImage"),count=document.getElementById("quickViewGalleryCount"),prev=document.getElementById("quickViewGalleryPrev"),next=document.getElementById("quickViewGalleryNext");
 section.hidden=true;quickGallery.images=[];quickGallery.index=0;
 const {data,error}=await supabase.from("product_showcase_images").select("id,image_url,sort_order").eq("product_id",product.id).order("sort_order").order("created_at");
 if(error||!data?.length||quickView.hidden)return;quickGallery.images=data;
 const show=n=>{quickGallery.index=(n+data.length)%data.length;img.src=data[quickGallery.index].image_url;img.alt="Foto showcase "+product.title;count.textContent=(quickGallery.index+1)+" / "+data.length;prev.disabled=next.disabled=data.length<2;};
 prev.onclick=()=>show(quickGallery.index-1);next.onclick=()=>show(quickGallery.index+1);
 let x=null;img.ontouchstart=e=>x=e.touches[0].clientX;img.ontouchend=e=>{if(x===null)return;const delta=e.changedTouches[0].clientX-x;if(Math.abs(delta)>35)show(quickGallery.index+(delta<0?1:-1));x=null;};show(0);section.hidden=false;
}

function closeQuickView() {
  quickView.hidden = true;
  quickView.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

quickViewClose.addEventListener("click", closeQuickView);
quickView.addEventListener("click", event => {
  if (event.target === quickView) closeQuickView();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !quickView.hidden) closeQuickView();
});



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
  return labels[value] || value || "Lainnya";
}

function formatPrice(product) {
  if (product.access_type === "free") return "GRATIS";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(product.price_idr);
}

function safeCoverUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function createProductCard(product) {
  const card = document.createElement("article");
  card.className = "card";
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", "Lihat detail produk " + (product.title || "M61 Hub"));

  const cover = document.createElement("div");
  cover.className = "cover";
  const coverUrl = safeCoverUrl(product.cover_url);

  if (coverUrl) {
    const image = document.createElement("img");
    image.src = coverUrl;
    image.alt = product.title ? "Gambar " + product.title : "Gambar produk";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    cover.append(image);
  } else {
    const mark = document.createElement("span");
    mark.className = "cover-mark";
    mark.textContent = "M61";
    cover.append(mark);
  }

  const info = document.createElement("div");
  info.className = "card-info";

  const meta = document.createElement("div");
  meta.className = "card-meta";
  meta.textContent = formatCategory(product.category) + " · " +
    (product.access_type === "free" ? "Gratis" : "Premium");

  const title = document.createElement("h2");
  title.textContent = product.title || "Produk M61 Hub";

  const description = document.createElement("p");
  description.textContent = product.short_description || "Belum ada deskripsi singkat.";

  // Panel stok hanya ditampilkan untuk produk UGC yang memiliki URL katalog Roblox.
  let stock = null;
  if (product.item_url && getRobloxAssetId(product.item_url)) {
    stock = document.createElement("div");
    stock.className = "ugc-stock loading";
    const stockLabel = document.createElement("small");
    stockLabel.className = "ugc-stock-label";
    stockLabel.textContent = "LIVE ROBLOX STOCK";
    const stockValue = document.createElement("strong");
    stockValue.textContent = "Memuat...";
    const stockNote = document.createElement("small");
    stockNote.className = "ugc-stock-note";
    stockNote.textContent = "Memeriksa stok...";
    stock.append(stockLabel, stockValue, stockNote);

  }

  info.append(meta, title, description);
  if (stock) {
    info.append(stock);
    updateStockElement(product.item_url, stock.querySelector(".ugc-stock strong"), stock.querySelector(".ugc-stock-note"), stock);
  }

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";
  const price = document.createElement("span");
  price.className = "card-price";
  price.textContent = formatPrice(product);
  const openLabel = document.createElement("span");
  openLabel.className = "card-open";
  openLabel.textContent = "Lihat produk →";
  bottom.append(price, openLabel);
  info.append(bottom);

  card.append(cover, info);
  const showDetails = () => openQuickView(product);
  card.addEventListener("click", showDetails);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      showDetails();
    }
  });
  return card;
}
function render() {
  const keyword = search.value.trim().toLocaleLowerCase("id-ID");
  const selectedType = typeFilter.value === "all" ? chipType : typeFilter.value;
  const selectedCategory = categoryFilter.value;

  const filtered = products.filter((product) => {
    const text = [product.title, product.short_description, product.description, product.category]
      .join(" ").toLocaleLowerCase("id-ID");
    return text.includes(keyword)
      && (selectedType === "all" || product.access_type === selectedType)
      && (selectedCategory === "all" || product.category === selectedCategory);
  });

  grid.replaceChildren(...filtered.map(createProductCard));
  grid.hidden = filtered.length === 0;
  state.hidden = filtered.length > 0;
  if (!filtered.length) {
    state.textContent = products.length
      ? "Tidak ada produk yang cocok dengan filter ini."
      : "Belum ada produk yang dipublikasikan. Silakan kembali lagi nanti.";
  }
}

async function loadProducts() {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, item_image_url, game_url, item_url, showcase_video_url, created_at")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) throw error;
    products = data || [];
    render();
    renderRecentlyViewed();
  } catch (error) {
    console.error("Catalog load failed:", error);
    state.hidden = false;
    state.textContent = "Katalog belum siap. Pastikan database marketplace sudah dipasang melalui Supabase SQL Editor. Jika sudah, periksa kembali kebijakan akses tabel products.";
    grid.hidden = true;
  }
}

search.addEventListener("input", render);
typeFilter.addEventListener("change", () => {
  chipType = "all";
  typeChips.forEach((chip) => chip.classList.toggle("active", chip.dataset.typeChip === "all"));
  render();
});
categoryFilter.addEventListener("change", render);
typeChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    chipType = chip.dataset.typeChip;
    typeFilter.value = "all";
    typeChips.forEach((item) => item.classList.toggle("active", item === chip));
    render();
  });
});

loadProducts();
let catalogRefreshing=false;
const refreshCatalog=async()=>{if(catalogRefreshing||document.visibilityState==="hidden")return;catalogRefreshing=true;try{await loadProducts()}finally{catalogRefreshing=false}};
const catalogChannel=supabase.channel("catalog-live")
  .on("postgres_changes",{event:"*",schema:"public",table:"products",filter:"status=eq.published"},refreshCatalog)
  .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Catalog Realtime:",status);if(status==="SUBSCRIBED")refreshCatalog()});
const catalogPoll=window.setInterval(refreshCatalog,15000);
const ugcStockPoll=window.setInterval(()=>{
  if(document.visibilityState==="hidden")return;
  for(const product of products){
    if(product.item_url && getRobloxAssetId(product.item_url)){
      const id=getRobloxAssetId(product.item_url);
      if(id) ugcStockCache.delete(id);
    }
  }
  render();
},UGC_STOCK_REFRESH_MS);
const onCatalogVisible=()=>{if(document.visibilityState==="visible")refreshCatalog()};
document.addEventListener("visibilitychange",onCatalogVisible);
window.addEventListener("beforeunload",()=>{window.clearInterval(catalogPoll);window.clearInterval(ugcStockPoll);document.removeEventListener("visibilitychange",onCatalogVisible);supabase.removeChannel(catalogChannel)});
