import { supabase } from "./supabase.js";

const form=document.getElementById("ticketForm");
const formMessage=document.getElementById("formMessage");
const list=document.getElementById("ticketList");
const title=document.getElementById("conversationTitle");
const meta=document.getElementById("conversationMeta");
const messages=document.getElementById("messages");
const replyForm=document.getElementById("replyForm");
const replyStatus=document.getElementById("replyStatus");
let currentUser=null;
let selectedTicket=null;
let tickets=[];

function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function statusText(s){return ({open:"Terbuka",in_progress:"Sedang diproses",answered:"Dijawab",closed:"Ditutup"})[s]||s}
function show(el,text,type=""){el.textContent=text;el.className="message "+type}
async function requireUser(){
 const {data:{user},error}=await supabase.auth.getUser();
 if(error||!user){location.href="./login.html?redirect="+encodeURIComponent("./support.html");return false}
 currentUser=user;return true;
}
async function loadTickets(){
 list.textContent="Memuat tiket...";
 const {data,error}=await supabase.from("support_tickets").select("id,subject,category,status,created_at,updated_at").order("updated_at",{ascending:false});
 if(error){list.textContent="Gagal memuat tiket: "+error.message;return}
 tickets=data||[];list.replaceChildren();
 if(!tickets.length){list.textContent="Kamu belum memiliki tiket bantuan.";return}
 for(const ticket of tickets){
  const b=node("button","ticketrow"+(ticket.id===selectedTicket?" active":""));
  b.type="button";b.append(node("strong","",ticket.subject),node("small","",statusText(ticket.status)+" · "+new Date(ticket.updated_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})));
  b.addEventListener("click",()=>openTicket(ticket.id));list.append(b);
 }
}
async function openTicket(id){
 selectedTicket=id;const ticket=tickets.find(t=>t.id===id);if(!ticket)return;
 title.textContent=ticket.subject;meta.textContent="Kategori: "+ticket.category+" · Status: "+statusText(ticket.status);
 replyForm.hidden=ticket.status==="closed";
 messages.textContent="Memuat percakapan...";
 const {data,error}=await supabase.from("support_ticket_messages").select("id,sender_id,sender_role,message,created_at").eq("ticket_id",id).order("created_at",{ascending:true});
 if(error){messages.textContent="Gagal memuat percakapan: "+error.message;return}
 messages.replaceChildren();
 for(const m of data||[]){
  const bubble=node("div","bubble"+(m.sender_role==="admin"?" admin":""));
  bubble.append(node("small","", (m.sender_role==="admin"?"Admin":"Kamu")+" · "+new Date(m.created_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})));
  bubble.append(document.createTextNode(m.message));messages.append(bubble);
 }
 if(!data?.length)messages.textContent="Belum ada pesan.";
 await loadTickets();
}
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!currentUser)return;
 const button=document.getElementById("createTicketButton");button.disabled=true;show(formMessage,"Mengirim tiket...");
 const {data:ticket,error}=await supabase.from("support_tickets").insert({user_id:currentUser.id,subject:document.getElementById("ticketSubject").value.trim(),category:document.getElementById("ticketCategory").value}).select("id").single();
 if(error){show(formMessage,"Gagal membuat tiket: "+error.message,"error");button.disabled=false;return}
 const {error:messageError}=await supabase.from("support_ticket_messages").insert({ticket_id:ticket.id,sender_id:currentUser.id,sender_role:"user",message:document.getElementById("ticketMessage").value.trim()});
 if(messageError){show(formMessage,"Tiket dibuat, tetapi pesan awal gagal dikirim. Buka tiket dan coba kirim ulang.","error");await loadTickets();button.disabled=false;return}
 form.reset();show(formMessage,"Tiket berhasil dikirim. Admin akan membalas melalui halaman ini.","success");await loadTickets();await openTicket(ticket.id);button.disabled=false;
});
replyForm.addEventListener("submit",async e=>{
 e.preventDefault();if(!selectedTicket||!currentUser)return;
 const button=document.getElementById("sendReplyButton");button.disabled=true;show(replyStatus,"Mengirim balasan...");
 const {error}=await supabase.from("support_ticket_messages").insert({ticket_id:selectedTicket,sender_id:currentUser.id,sender_role:"user",message:document.getElementById("replyMessage").value.trim()});
 if(error){show(replyStatus,"Gagal mengirim balasan: "+error.message,"error");button.disabled=false;return}
 document.getElementById("replyMessage").value="";show(replyStatus,"Balasan terkirim.","success");await openTicket(selectedTicket);button.disabled=false;
});
document.getElementById("refreshTickets").addEventListener("click",loadTickets);
if(await requireUser())await loadTickets();
