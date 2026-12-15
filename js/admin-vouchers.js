import { supabase } from "./supabase.js";

const form=document.getElementById("voucherForm");
const list=document.getElementById("voucherList");
const status=document.getElementById("formStatus");
const save=document.getElementById("saveButton");
const cancel=document.getElementById("cancelButton");
let vouchers=[];
let editingId=null;
const el=id=>document.getElementById(id);
const dateValue=value=>value?new Date(value).toISOString():"";

function resetForm(){
  editingId=null;form.reset();el("minimum").value="0";el("active").value="true";
  el("formHeading").textContent="Buat voucher baru";save.textContent="Simpan voucher";cancel.hidden=true;
}
function displayVoucher(v){
  const card=document.createElement("article");card.className="voucher";
  const info=document.createElement("div");
  const title=document.createElement("strong");title.textContent=v.code;
  const detail=document.createElement("div");detail.className="muted";
  detail.textContent=(v.discount_type==="percent"?v.discount_value+"%":"Rp"+Number(v.discount_value).toLocaleString("id-ID"))+
    " · Minimum Rp"+Number(v.min_subtotal_idr).toLocaleString("id-ID")+
    " · Terpakai "+v.redemption_count+(v.max_redemptions?" / "+v.max_redemptions:"")+
    " · "+(v.is_active?"Aktif":"Nonaktif");
  info.append(title,detail);
  const actions=document.createElement("div");actions.className="actions";
  const edit=document.createElement("button");edit.className="btn";edit.type="button";edit.textContent="Edit";
  edit.addEventListener("click",()=>editVoucher(v));
  const toggle=document.createElement("button");toggle.className="btn danger";toggle.type="button";toggle.textContent=v.is_active?"Nonaktifkan":"Aktifkan";
  toggle.addEventListener("click",()=>toggleVoucher(v));
  actions.append(edit,toggle);card.append(info,actions);return card;
}
async function load(){
  const {data,error}=await supabase.from("vouchers").select("*").order("created_at",{ascending:false});
  if(error){list.textContent="Gagal memuat voucher: "+error.message;return;}
  vouchers=data||[];list.replaceChildren();
  if(!vouchers.length){list.textContent="Belum ada voucher.";return;}
  for(const v of vouchers)list.append(displayVoucher(v));
}
function editVoucher(v){
  editingId=v.id;el("code").value=v.code;el("discountType").value=v.discount_type;
  el("discountValue").value=v.discount_value;el("minimum").value=v.min_subtotal_idr;
  el("maximum").value=v.max_discount_idr??"";el("maxUses").value=v.max_redemptions??"";
  el("startsAt").value=v.starts_at?new Date(v.starts_at).toISOString().slice(0,16):"";
  el("expiresAt").value=v.expires_at?new Date(v.expires_at).toISOString().slice(0,16):"";
  el("active").value=String(v.is_active);el("formHeading").textContent="Edit voucher";
  save.textContent="Simpan perubahan";cancel.hidden=false;window.scrollTo({top:0,behavior:"smooth"});
}
async function toggleVoucher(v){
  const {error}=await supabase.from("vouchers").update({is_active:!v.is_active}).eq("id",v.id);
  if(error){status.textContent="Gagal mengubah status: "+error.message;return;}
  status.textContent="Status voucher diperbarui.";await load();
}
form.addEventListener("submit",async event=>{
  event.preventDefault();status.textContent="";
  const code=el("code").value.trim().toUpperCase();
  const type=el("discountType").value;
  const value=Number(el("discountValue").value);
  const minimum=Number(el("minimum").value||0);
  const maximum=el("maximum").value===""?null:Number(el("maximum").value);
  const maxUses=el("maxUses").value===""?null:Number(el("maxUses").value);
  if(!/^[A-Z0-9_-]{3,40}$/.test(code)){status.textContent="Kode harus 3–40 karakter: huruf, angka, _ atau -.";return;}
  if(!Number.isInteger(value)||value<1||(type==="percent"&&value>100)){status.textContent="Nilai diskon tidak valid.";return;}
  if(!Number.isInteger(minimum)||minimum<0||(maximum!==null&&(!Number.isInteger(maximum)||maximum<1))||(maxUses!==null&&(!Number.isInteger(maxUses)||maxUses<1))){status.textContent="Minimum, maksimum diskon, atau kuota tidak valid.";return;}
  const starts=el("startsAt").value?new Date(el("startsAt").value).toISOString():null;
  const expires=el("expiresAt").value?new Date(el("expiresAt").value).toISOString():null;
  if(starts&&expires&&new Date(expires)<=new Date(starts)){status.textContent="Tanggal berakhir harus setelah tanggal mulai.";return;}
  const payload={code,discount_type:type,discount_value:value,min_subtotal_idr:minimum,max_discount_idr:maximum,max_redemptions:maxUses,starts_at:starts,expires_at:expires,is_active:el("active").value==="true"};
  save.disabled=true;
  const result=editingId
    ? await supabase.from("vouchers").update(payload).eq("id",editingId)
    : await supabase.from("vouchers").insert({...payload,created_by:(await supabase.auth.getUser()).data.user?.id});
  save.disabled=false;
  if(result.error){status.textContent="Gagal menyimpan voucher: "+result.error.message;return;}
  status.textContent="Voucher berhasil disimpan.";resetForm();await load();
});
cancel.addEventListener("click",resetForm);

async function init(){
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user){location.href="./login.html?redirect="+encodeURIComponent("./admin-vouchers.html");return;}
  const {data:profile, error:profileError}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profileError||profile?.role!=="admin"){document.querySelector("main").textContent="Akses admin diperlukan.";return;}
  await load();
}
init();
