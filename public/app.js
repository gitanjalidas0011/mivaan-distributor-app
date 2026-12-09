import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, doc, getDoc, collection, addDoc, getDocs, query, where, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// Firebase web configuration for MIVAAN Distributor.
const firebaseConfig = {
  apiKey: "AIzaSyD5xvlrS0dmKRvI0APXahXFQBa3zS0OE3o",
  authDomain: "mivaan-distributor.firebaseapp.com",
  projectId: "mivaan-distributor",
  storageBucket: "mivaan-distributor.firebasestorage.app",
  messagingSenderId: "871686680072",
  appId: "1:871686680072:web:9181825f7836e5b8906bbd",
  measurementId: "G-2Z5SB550D8"
};

const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n||0));
const dateText = ts => ts?.toDate ? ts.toDate().toLocaleDateString("en-IN") : "—";
let auth, db, currentUser, profile, data={retailers:[],products:[],orders:[],payments:[]};

const show = (id, yes=true) => $(id).classList.toggle("hidden",!yes);
function msg(text){ $("notice").textContent=text; show("notice",!!text); }
function table(headers, rows){ if(!rows.length)return '<div class="empty">No records yet.</div>'; return `<table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`; }
function row(cells){return `<tr>${cells.map(x=>`<td>${x??"—"}</td>`).join("")}</tr>`;}
function canStaff(){return ["admin","staff"].includes(profile?.role);}
function isAdmin(){return profile?.role==="admin";}
function escapeHtml(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

async function loadData(){
  const productsPromise=getDocs(collection(db,"products"));
  let retailersPromise, ordersPromise, paymentsPromise;
  if(profile.role==="retailer"){
    retailersPromise=profile.retailerId
      ? getDoc(doc(db,"retailers",profile.retailerId))
      : Promise.resolve(null);
    ordersPromise=getDocs(query(collection(db,"orders"),where("retailerId","==",profile.retailerId)));
    paymentsPromise=getDocs(query(collection(db,"payments"),where("retailerId","==",profile.retailerId)));
  } else {
    retailersPromise=getDocs(collection(db,"retailers"));
    ordersPromise=getDocs(collection(db,"orders"));
    paymentsPromise=getDocs(collection(db,"payments"));
  }
  const [r,p,o,pay]=await Promise.all([retailersPromise,productsPromise,ordersPromise,paymentsPromise]);
  data.retailers=profile.role==="retailer"
    ? (r && r.exists() ? [{id:r.id,...r.data()}] : [])
    : r.docs.map(d=>({id:d.id,...d.data()}));
  data.products=p.docs.map(d=>({id:d.id,...d.data()}));
  data.orders=o.docs.map(d=>({id:d.id,...d.data()}));
  data.payments=pay.docs.map(d=>({id:d.id,...d.data()}));
  render();
}
function render(){
  $("stat-orders").textContent=data.orders.length;
  $("stat-sales").textContent=money(data.orders.reduce((s,x)=>s+Number(x.total||0),0));
  $("stat-retailers").textContent=data.retailers.length;
  $("stat-products").textContent=data.products.length;
  const recent=[...data.orders].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).slice(0,6);
  $("recent-orders").innerHTML=table(["Order","Retailer","Total","Status"],recent.map(x=>row([x.id.slice(-6).toUpperCase(),escapeHtml(x.retailerName),money(x.total),escapeHtml(x.status||"New")])));
  $("orders-table").innerHTML=table(["Order","Date","Retailer","Item","Qty","Total","Status"],[...data.orders].sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).map(x=>row([x.id.slice(-6).toUpperCase(),dateText(x.createdAt),escapeHtml(x.retailerName),escapeHtml(x.productName),x.quantity,money(x.total),escapeHtml(x.status||"New")])));
  $("products-table").innerHTML=table(["Product","Brand","SKU","MRP","Purchase","Stock"],data.products.map(x=>row([escapeHtml(x.name),escapeHtml(x.brand),escapeHtml(x.sku),money(x.mrp),money(x.cost),x.stock??0])));
  $("retailers-table").innerHTML=table(["Shop","Contact","Mobile","Area","Address"],data.retailers.map(x=>row([escapeHtml(x.name),escapeHtml(x.contact),escapeHtml(x.mobile),escapeHtml(x.area),escapeHtml(x.address)])));
  $("payments-table").innerHTML=table(["Date","Retailer","Amount","Mode","Reference"],data.payments.map(x=>row([dateText(x.createdAt),escapeHtml(x.retailerName),money(x.amount),escapeHtml(x.mode),escapeHtml(x.note)])));
  const opts=data.retailers.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join("");
  $("order-retailer").innerHTML=opts; $("pay-retailer").innerHTML=opts;
  $("order-product").innerHTML=data.products.map(x=>`<option value="${x.id}" data-price="${Number(x.mrp||0)}">${escapeHtml(x.name)} · ${money(x.mrp)}</option>`).join("");
}
function setRoleUI(){
  $("role-pill").textContent=String(profile.role||"user").toUpperCase();
  $("user-label").textContent=currentUser.email||"Signed in";
  document.querySelectorAll(".admin-only").forEach(e=>e.classList.toggle("hidden",!isAdmin()));
  document.querySelectorAll(".staff-only").forEach(e=>e.classList.toggle("hidden",!canStaff()));
  if(profile.role==="retailer"){
    ["products","retailers"].forEach(v=>document.querySelector(`[data-view="${v}"]`)?.classList.add("hidden"));
  }
}
function navigate(view){
  document.querySelectorAll(".view").forEach(x=>x.classList.add("hidden"));
  $("view-"+view)?.classList.remove("hidden");
  document.querySelectorAll(".nav-btn").forEach(x=>x.classList.toggle("active",x.dataset.view===view));
  $("page-title").textContent=({dashboard:"Dashboard",orders:"Orders",products:"Products & Stock",retailers:"Retailers",payments:"Payments",users:"User access"})[view]||"Dashboard";
}
function wire(){
  $("login-form").addEventListener("submit",async e=>{e.preventDefault();$("auth-message").textContent="Signing in…";try{await signInWithEmailAndPassword(auth,$("email").value,$("password").value);}catch(err){$("auth-message").textContent=err.message;}});
  $("logout").onclick=()=>signOut(auth);
  $("nav").addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b)navigate(b.dataset.view);});
  document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>navigate(b.dataset.go));
  const toggle=(button,wrap)=>$(button).onclick=()=>show(wrap);
  toggle("new-order","order-form-wrap");toggle("new-product","product-form-wrap");toggle("new-retailer","retailer-form-wrap");toggle("new-payment","payment-form-wrap");
  [["cancel-order","order-form-wrap"],["cancel-product","product-form-wrap"],["cancel-retailer","retailer-form-wrap"],["cancel-payment","payment-form-wrap"]].forEach(([b,w])=>$(b).onclick=()=>show(w,false));
  $("order-product").onchange=()=>{const opt=$("order-product").selectedOptions[0];if(opt)$("order-price").value=opt.dataset.price;};
  $("order-form").onsubmit=async e=>{e.preventDefault();try{
    const retailer=data.retailers.find(x=>x.id===$("order-retailer").value), product=data.products.find(x=>x.id===$("order-product").value);
    const quantity=Number($("order-qty").value), price=Number($("order-price").value);
    if(!retailer||!product)throw new Error("Add a retailer and product before creating an order.");
    await addDoc(collection(db,"orders"),{retailerId:retailer.id,retailerName:retailer.name,productId:product.id,productName:product.name,quantity,unitPrice:price,total:quantity*price,notes:$("order-notes").value,status:"New",createdBy:currentUser.uid,createdAt:serverTimestamp()});
    e.target.reset();show("order-form-wrap",false);await loadData();navigate("orders");msg("Order saved.");
  }catch(err){msg(err.message);}};
  $("product-form").onsubmit=async e=>{e.preventDefault();try{await addDoc(collection(db,"products"),{name:$("p-name").value.trim(),brand:$("p-brand").value.trim(),sku:$("p-sku").value.trim(),mrp:Number($("p-mrp").value),cost:Number($("p-cost").value),stock:Number($("p-stock").value),active:true,createdAt:serverTimestamp()});e.target.reset();show("product-form-wrap",false);await loadData();msg("Product saved.");}catch(err){msg(err.message);}};
  $("retailer-form").onsubmit=async e=>{e.preventDefault();try{await addDoc(collection(db,"retailers"),{name:$("r-name").value.trim(),contact:$("r-contact").value.trim(),mobile:$("r-mobile").value.trim(),area:$("r-area").value.trim(),address:$("r-address").value.trim(),createdAt:serverTimestamp()});e.target.reset();show("retailer-form-wrap",false);await loadData();msg("Retailer saved.");}catch(err){msg(err.message);}};
  $("payment-form").onsubmit=async e=>{e.preventDefault();try{const r=data.retailers.find(x=>x.id===$("pay-retailer").value);if(!r)throw new Error("Select a retailer.");await addDoc(collection(db,"payments"),{retailerId:r.id,retailerName:r.name,amount:Number($("pay-amount").value),mode:$("pay-mode").value,note:$("pay-note").value,createdBy:currentUser.uid,createdAt:serverTimestamp()});e.target.reset();show("payment-form-wrap",false);await loadData();msg("Payment saved.");}catch(err){msg(err.message);}};
}
async function start(){
  try{
    if(firebaseConfig.apiKey.startsWith("PASTE"))throw new Error("Firebase setup is required. Follow README.md and add your Firebase configuration in public/app.js.");
    const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);wire();
    onAuthStateChanged(auth,async user=>{
      currentUser=user;
      if(!user){show("loading",false);show("app",false);show("auth",true);return;}
      try{
        const snap=await getDoc(doc(db,"users",user.uid));
        if(!snap.exists())throw new Error("Your user profile is missing. Ask the administrator to add your UID to the users collection.");
        profile=snap.data();
        if(!["admin","staff","retailer"].includes(profile.role))throw new Error("Your account role is not configured.");
        show("loading",false);show("auth",false);show("app",true);setRoleUI();await loadData();navigate("dashboard");
      }catch(err){await signOut(auth);show("loading",false);show("auth",true);$("auth-message").textContent=err.message;}
    });
  }catch(err){show("loading",false);show("auth",true);$("auth-message").textContent=err.message;}
}
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
start();
