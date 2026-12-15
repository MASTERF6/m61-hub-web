import { supabase } from "./supabase.js";

const grid = document.getElementById("adminStatsGrid");
const message = document.getElementById("statsMessage");
const topList = document.getElementById("topProductsList");
const updatedAt = document.getElementById("statsUpdatedAt");
const trendContainer = document.getElementById("salesTrend");
const reloadButton = document.getElementById("reloadStatsButton");

function formatMoney(value) {
  return new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value || 0);
}
function statCard(label,value,note) {
  const card=document.createElement("article");
  card.style.cssText="padding:15px;border:1px solid rgba(159,171,211,.15);border-radius:12px;background:#0b101c;min-width:0";
  const name=document.createElement("div");
  name.style.cssText="font-size:11px;color:#9aa4bd";
  name.textContent=label;
  const number=document.createElement("strong");
  number.style.cssText="display:block;margin:8px 0;font-size:clamp(19px,3vw,26px);overflow-wrap:anywhere";
  number.textContent=value;
  const detail=document.createElement("div");
  detail.style.cssText="font-size:10px;color:#9aa4bd;line-height:1.5";
  detail.textContent=note || "";
  card.append(name,number,detail);
  return card;
}
function showSalesTrend(orders) {
  if (!trendContainer) return;
  trendContainer.replaceChildren();
  const days = [];
  for (let i=6;i>=0;i--) {
    const date = new Date();
    date.setHours(0,0,0,0);
    date.setDate(date.getDate()-i);
    days.push({date,label:date.toLocaleDateString("id-ID",{day:"2-digit",month:"short"}),revenue:0,count:0});
  }
  for (const order of orders) {
    if (order.status !== "approved") continue;
    const day = days.find(item => item.date.toDateString() === new Date(order.created_at).toDateString());
    if (day) { day.revenue += Number(order.amount_idr || 0); day.count++; }
  }
  const max = Math.max(1,...days.map(day=>day.revenue));
  for (const day of days) {
    const row=document.createElement("div");
    row.style.cssText="display:grid;grid-template-columns:64px minmax(0,1fr) minmax(80px,auto);gap:10px;align-items:center;font-size:11px";
    const label=document.createElement("span"); label.textContent=day.label; label.style.color="#9aa4bd";
    const track=document.createElement("div"); track.style.cssText="height:12px;border-radius:99px;background:#202940;overflow:hidden";
    const bar=document.createElement("div"); bar.style.cssText="height:100%;width:"+Math.round(day.revenue/max*100)+"%;border-radius:99px;background:linear-gradient(90deg,#8264ef,#527be9)";
    track.append(bar);
    const value=document.createElement("strong"); value.textContent=day.revenue ? formatMoney(day.revenue) : "—"; value.style.textAlign="right";
    row.append(label,track,value); trendContainer.append(row);
  }
}

function showTopProducts(orders,products) {
  topList.replaceChildren();
  const productNames=new Map((products||[]).map(p=>[p.id,p.title]));
  const counts=new Map();
  for(const order of orders.filter(o=>o.status==="approved")){
    counts.set(order.product_id,(counts.get(order.product_id)||0)+1);
  }
  const top=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5);
  if(!top.length){
    topList.textContent="Belum ada produk dengan pesanan yang disetujui.";
    return;
  }
  top.forEach(([id,count],index)=>{
    const row=document.createElement("div");
    row.style.cssText="display:flex;justify-content:space-between;gap:12px;padding:11px 12px;border:1px solid rgba(159,171,211,.12);border-radius:9px;background:#0b101c";
    const title=document.createElement("span");
    title.textContent=(index+1)+". "+(productNames.get(id)||"Produk");
    const number=document.createElement("strong");
    number.textContent=count+" pesanan";
    row.append(title,number);
    topList.append(row);
  });
}
async function loadStats(){
  reloadButton.disabled=true;
  message.textContent="Memeriksa akses admin dan memuat data...";
  grid.replaceChildren();
  topList.replaceChildren();

  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user){
    message.textContent="Login sebagai admin diperlukan.";
    reloadButton.disabled=false;
    return;
  }
  const {data:profile,error:profileError}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profileError||profile?.role!=="admin"){
    message.textContent="Akses ditolak. Statistik hanya tersedia untuk administrator.";
    reloadButton.disabled=false;
    return;
  }

  const queries=await Promise.all([
    supabase.from("profiles").select("id",{count:"exact",head:true}),
    supabase.from("products").select("id,title,status,access_type"),
    supabase.from("orders").select("id,product_id,amount_idr,status,created_at,reviewed_at"),
    supabase.from("product_entitlements").select("id,expires_at"),
    supabase.from("product_reviews").select("id,rating",{count:"exact"}),
    supabase.from("vouchers").select("id,is_active")
  ]);
  const [usersQ,productsQ,ordersQ,accessQ,reviewsQ,vouchersQ]=queries;
  const fatal=[productsQ,ordersQ].find(q=>q.error);
  if(fatal){
    message.textContent="Statistik belum dapat dimuat: "+fatal.error.message;
    reloadButton.disabled=false;
    return;
  }

  const products=productsQ.data||[];
  const orders=ordersQ.data||[];
  const access=accessQ.error?[]:(accessQ.data||[]);
  const approved=orders.filter(o=>o.status==="approved");
  const pending=orders.filter(o=>o.status==="pending");
  const rejected=orders.filter(o=>o.status==="rejected");
  const revenue=approved.reduce((sum,o)=>sum+Number(o.amount_idr||0),0);
  const today = new Date(); today.setHours(0,0,0,0);
  const start7 = new Date(today); start7.setDate(start7.getDate()-6);
  const revenue7 = approved.filter(o=>new Date(o.reviewed_at || o.created_at)>=start7).reduce((sum,o)=>sum+Number(o.amount_idr||0),0);
  const revenue30 = approved.filter(o=>new Date(o.reviewed_at || o.created_at).getTime()>=Date.now()-30*86400000 && new Date(o.reviewed_at || o.created_at).getTime()<=Date.now()).reduce((sum,o)=>sum+Number(o.amount_idr||0),0);
  const averageOrder = approved.length ? revenue/approved.length : 0;
  const conversion = orders.length ? approved.length/orders.length*100 : 0;
  const now=Date.now();
  const activeAccess=access.filter(e=>!e.expires_at||new Date(e.expires_at).getTime()>now).length;
  const activeProducts=products.filter(p=>p.status==="published").length;
  const premiumProducts=products.filter(p=>p.access_type==="premium").length;
  const activeVouchers=vouchersQ.error?null:(vouchersQ.data||[]).filter(v=>v.is_active).length;
  const avgRating=reviewsQ.error||!reviewsQ.data?.length?null:
    (reviewsQ.data.reduce((sum,r)=>sum+Number(r.rating||0),0)/reviewsQ.data.length).toFixed(1);

  const stats=[
    ["Total akun",usersQ.error?"—":String(usersQ.count??0),"Akun terdaftar"],
    ["Produk terbit",String(activeProducts),premiumProducts+" produk premium"],
    ["Total pesanan",String(orders.length),pending.length+" menunggu · "+approved.length+" disetujui"],
    ["Omzet disetujui",formatMoney(revenue),approved.length+" pesanan disetujui"],
    ["Omzet 7 hari",formatMoney(revenue7),"Dari pesanan yang disetujui"],
    ["Omzet 30 hari",formatMoney(revenue30),"Dari pesanan yang disetujui"],
    ["Rata-rata pesanan",formatMoney(averageOrder),"Nilai rata-rata pesanan disetujui"],
    ["Approval rate",conversion.toFixed(1)+"%","Persentase pesanan yang disetujui"],
    ["Akses aktif",String(activeAccess),accessQ.error?"Data akses tidak tersedia":"Termasuk akses tanpa batas"],
    ["Review",reviewsQ.error?"—":String(reviewsQ.count??0),avgRating===null?"Belum ada rating":"Rata-rata "+avgRating+"/5"],
    ["Pesanan ditolak",String(rejected.length),"Pesanan berstatus rejected"],
    ["Voucher aktif",activeVouchers===null?"—":String(activeVouchers),vouchersQ.error?"Data voucher tidak tersedia":"Voucher berstatus aktif"]
  ];
  stats.forEach(([label,value,note])=>grid.append(statCard(label,value,note)));
  showTopProducts(orders,products);
  showSalesTrend(orders);
  const warnings=[];
  if(usersQ.error) warnings.push("akun");
  if(accessQ.error) warnings.push("akses");
  if(reviewsQ.error) warnings.push("review");
  if(vouchersQ.error) warnings.push("voucher");
  message.textContent=warnings.length
    ?"Statistik utama dimuat. Sebagian data tidak tersedia: "+warnings.join(", ")+"."
    :"Semua statistik berhasil dimuat.";
  updatedAt.textContent="Terakhir diperbarui: "+new Date().toLocaleString("id-ID");
  reloadButton.disabled=false;
}
let statsLoading = false;
async function refreshStats() {
  if (statsLoading || document.visibilityState === "hidden") return;
  statsLoading = true;
  try { await loadStats(); } catch (error) {
    console.error("Admin statistics refresh failed:", error);
    message.textContent = "Statistik gagal diperbarui.";
    reloadButton.disabled = false;
  } finally { statsLoading = false; }
}
reloadButton.addEventListener("click",()=>loadStats().catch(error=>{
  console.error("Admin statistics error:",error);
  message.textContent="Terjadi kesalahan saat memuat statistik.";
  reloadButton.disabled=false;
}));
loadStats().catch(error=>{
  console.error("Admin statistics error:",error);
  message.textContent="Terjadi kesalahan saat memuat statistik.";
  reloadButton.disabled=false;
});

const statsChannel = supabase.channel("admin-sales-stats")
  .on("postgres_changes",{event:"*",schema:"public",table:"orders"},refreshStats)
  .on("postgres_changes",{event:"*",schema:"public",table:"products"},refreshStats)
  .on("postgres_changes",{event:"*",schema:"public",table:"profiles"},refreshStats)
  .subscribe();
const statsPoll = window.setInterval(refreshStats,30000);
window.addEventListener("beforeunload",()=>{window.clearInterval(statsPoll);supabase.removeChannel(statsChannel);});
