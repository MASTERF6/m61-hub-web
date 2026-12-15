import { supabase } from "./supabase.js";
const list=document.getElementById("ticketList"),title=document.getElementById("ticketTitle"),meta=document.getElementById("ticketMeta"),messages=document.getElementById("messages"),form=document.getElementById("replyForm"),result=document.getElementById("result");
let tickets=[],selected=null,user=null;
function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const labels={open:"Terbuka",in_progress:"Sedang diproses",answered:"Dijawab",closed:"Ditutup"};
async function init(){
 const {data:{user:u}}=await supabase.auth.getUser();user=u;
 if(!user){location.href="./login.html?redirect="+encodeURIComponent("./admin-support.html");return}
 const {data:profile,error}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(error||profile?.role!=="admin"){document.querySelector(".wrap").textContent="Akses ditolak. Halaman ini hanya untuk admin.";return}
 await load();
}
async function load(){
 list.textContent="Memuat tiket...";
 const {data,error}=await supabase.from("support_tickets").select("id,user_id,subject,category,status,created_at,updated_at").order("updated_at",{ascending:false});
 if(error){list.textContent="Gagal memuat tiket: "+error.message;return}
 tickets=data||[];list.replaceChildren();
 if(!tickets.length){list.textContent="Belum ada tiket masuk.";return}
 for(const t of tickets){const b=node("button","ticket"+(t.id===selected?" active":""));b.type="button";b.append(node("strong","",t.subject),node("small","",labels[t.status]+" · "+t.category+" · "+new Date(t.updated_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})));b.addEventListener("click",()=>open(t.id));list.append(b)}
}
async function open(id){
 selected=id;const t=tickets.find(x=>x.id===id);if(!t)return;
 title.textContent=t.subject;meta.textContent="User ID: "+t.user_id+" · Kategori: "+t.category+" · Dibuat: "+new Date(t.created_at).toLocaleString("id-ID");
 document.getElementById("status").value=t.status;form.hidden=false;messages.textContent="Memuat percakapan...";
 const {data,error}=await supabase.from("support_ticket_messages").select("id,sender_id,sender_role,message,created_at").eq("ticket_id",id).order("created_at",{ascending:true});
 if(error){messages.textContent="Gagal memuat pesan: "+error.message;return}
 messages.replaceChildren();
 for(const m of data||[]){const b=node("div","bubble"+(m.sender_role==="user"?" user":""));b.append(node("small","",m.sender_role==="admin"?"Admin":"Pengguna")+"");b.append(document.createTextNode(m.message));messages.append(b)}
}
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!selected)return;
 const send=document.getElementById("send");send.disabled=true;result.textContent="Menyimpan...";
 const reply=document.getElementById("reply").value.trim(),status=document.getElementById("status").value;
 const {error:msgError}=await supabase.from("support_ticket_messages").insert({ticket_id:selected,sender_id:user.id,sender_role:"admin",message:reply});
 if(msgError){result.textContent="Gagal mengirim balasan: "+msgError.message;send.disabled=false;return}
 const {error:updateError}=await supabase.from("support_tickets").update({status}).eq("id",selected);
 if(updateError){result.textContent="Balasan terkirim, tetapi status gagal diperbarui: "+updateError.message;send.disabled=false;await load();return}
 document.getElementById("reply").value="";result.textContent="Balasan terkirim dan status diperbarui.";
 await load();await open(selected);send.disabled=false;
});
document.getElementById("refresh").addEventListener("click",load);
init().catch(e=>{console.error(e);list.textContent="Terjadi kesalahan saat memuat tiket."});
