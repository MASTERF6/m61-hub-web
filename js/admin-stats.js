import { supabase } from "./supabase.js";

const grid = document.getElementById("adminStatsGrid");
const message = document.getElementById("statsMessage");
const topList = document.getElementById("topProductsList");
const updatedAt = document.getElementById("statsUpdatedAt");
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
    supabase.from("orders").select("id,product_id,amount_idr,status,created_at"),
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
    ["Akses aktif",String(activeAccess),accessQ.error?"Data akses tidak tersedia":"Termasuk akses tanpa batas"],
    ["Review",reviewsQ.error?"—":String(reviewsQ.count??0),avgRating===null?"Belum ada rating":"Rata-rata "+avgRating+"/5"],
    ["Pesanan ditolak",String(rejected.length),"Pesanan berstatus rejected"],
    ["Voucher aktif",activeVouchers===null?"—":String(activeVouchers),vouchersQ.error?"Data voucher tidak tersedia":"Voucher berstatus aktif"]
  ];
  stats.forEach(([label,value,note])=>grid.append(statCard(label,value,note)));
  showTopProducts(orders,products);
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
