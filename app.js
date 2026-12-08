(() => {
 const $=id=>document.getElementById(id), cfg=window.MYBLUENEST_CONFIG||{};
 let db=null, session=null, me=null, selected=null, live=null, mode="user";
 const say=(id,t)=>$(id).textContent=t||"";
 const configured=cfg.SUPABASE_URL?.startsWith("https://") && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes("PASTE_");
 if(configured && window.supabase) db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);

 document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{
   mode=btn.dataset.tab;
   document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));
   $("userLinks").classList.toggle("hide",mode==="admin");
   $("signupForm").classList.add("hide");$("loginForm").classList.remove("hide");
   say("loginMessage","");
 }));
 $("showSignup").onclick=()=>{$("loginForm").classList.add("hide");$("userLinks").classList.add("hide");$("signupForm").classList.remove("hide");};
 $("backLogin").onclick=()=>{$("signupForm").classList.add("hide");$("loginForm").classList.remove("hide");$("userLinks").classList.remove("hide");};
 $("loginForm").addEventListener("submit",async e=>{
   e.preventDefault();
   if(!db){say("loginMessage","Connect Supabase first: add the project URL and public anon key in config.js.");return;}
   say("loginMessage","Please wait...");
   const username=$("loginUsername").value.trim();
   let email=username;
   if(!username.includes("@")){
     const {data,error}=await db.rpc("email_for_username",{wanted_username:username.toLowerCase()});
     if(error||!data){say("loginMessage","Username not found. Check your username or use your email.");return;}
     email=data;
   }
   const {error}=await db.auth.signInWithPassword({email,password:$("loginPassword").value});
   if(error){say("loginMessage",error.message);return;}
   // Admin tab is an additional UI route, not a separate insecure PIN check.
 });
 $("signupForm").addEventListener("submit",async e=>{
   e.preventDefault();
   if(!db){say("signupMessage","Connect Supabase first: add the project URL and public anon key in config.js.");return;}
   say("signupMessage","Creating account...");
   const username=$("signupUsername").value.trim().toLowerCase(),email=$("signupEmail").value.trim().toLowerCase(),password=$("signupPassword").value;
   const {data,error}=await db.auth.signUp({email,password,options:{data:{username}}});
   say("signupMessage",error?error.message:(data.session?"Account created.":"Check your email to confirm your account."));
 });
 $("forgotPassword").onclick=async()=>{
   if(!db){say("loginMessage","Connect Supabase first in config.js.");return;}
   const name=$("loginUsername").value.trim();let email=name;
   if(!name.includes("@")){const r=await db.rpc("email_for_username",{wanted_username:name.toLowerCase()});email=r.data||"";}
   if(!email.includes("@")){say("loginMessage","Enter your username or email first.");return;}
   const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
   say("loginMessage",error?error.message:"Password reset email sent.");
 };
 $("logoutBtn").onclick=async()=>{
   if(!db)return;
   if(me)await db.rpc("clear_my_chat_copies");
   if(live)await db.removeChannel(live);
   await db.auth.signOut();
 };
 $("searchInput").addEventListener("input",debounce(search,250));
 $("closeChat").onclick=async()=>{if(live)await db.removeChannel(live);live=null;selected=null;$("chatPanel").classList.add("hide");};
 $("sendForm").addEventListener("submit",send);
 $("adminUsers").addEventListener("click",async e=>{
   const id=e.target.dataset.delete;if(!id||!confirm("Permanently delete this account?"))return;
   const {error}=await db.rpc("admin_delete_profile",{target_user:id});
   say("adminMessage",error?error.message:"Account deleted.");loadUsers();
 });
 if(db){
   db.auth.onAuthStateChange((_event,s)=>setTimeout(()=>{session=s;s?enter():showLogin();},0));
   db.auth.getSession().then(({data})=>{session=data.session;if(session)enter();});
 } else {
   // Keep all controls active and clearly explain why authentication cannot work yet.
   $("loginForm").addEventListener("submit",()=>{});
 }
 function showLogin(){$("authView").classList.remove("hide");$("appView").classList.add("hide");me=null;selected=null;}
 async function enter(){
   if(!session?.user)return;
   const {data,error}=await db.from("profiles").select("id,username,email,role,created_at").eq("id",session.user.id).single();
   if(error){say("loginMessage","Profile setup error: "+error.message);return;}
   me=data;
   if(mode==="admin" && me.role!=="admin"){
     await db.auth.signOut();
     say("loginMessage","This account does not have administrator access.");
     return;
   }
   $("authView").classList.add("hide");$("appView").classList.remove("hide");
   $("userView").classList.toggle("hide",me.role==="admin");$("adminView").classList.toggle("hide",me.role!=="admin");
   if(me.role==="admin")loadUsers();
 }
 async function search(){
   if(!me||me.role==="admin")return;
   const term=$("searchInput").value.trim();$("searchResults").replaceChildren();
   if(term.length<2)return;
   const {data,error}=await db.rpc("search_users",{search_term:term});
   if(error){$("searchResults").textContent=error.message;return;}
   if(!data?.length){$("searchResults").textContent="No users found.";return;}
   data.forEach(u=>{
     const row=document.createElement("div");row.className="result";
     const label=document.createElement("b");label.textContent=u.username;
     const button=document.createElement("button");button.textContent="Chat";button.onclick=()=>openChat(u);
     row.append(label,button);$("searchResults").append(row);
   });
 }
 async function openChat(user){
   selected=user;$("chatPanel").classList.remove("hide");$("chatName").textContent=user.username;
   await loadMessages();
   if(live)await db.removeChannel(live);
   live=db.channel("mybluenest-"+[me.id,user.id].sort().join("-"))
    .on("postgres_changes",{event:"*",schema:"public",table:"messages"},p=>{
      const m=p.new;if(m&&((m.sender_id===me.id&&m.recipient_id===user.id)||(m.sender_id===user.id&&m.recipient_id===me.id)))loadMessages();
    }).subscribe();
 }
 async function loadMessages(){
   if(!selected)return;
   const {data,error}=await db.from("messages").select("*")
    .or(`and(sender_id.eq.${me.id},recipient_id.eq.${selected.id},sender_visible.eq.true),and(sender_id.eq.${selected.id},recipient_id.eq.${me.id},recipient_visible.eq.true)`)
    .order("created_at",{ascending:true});
   if(error){$("messages").textContent=error.message;return;}
   $("messages").replaceChildren();
   (data||[]).forEach(m=>{
     const bubble=document.createElement("div");bubble.className="bubble"+(m.sender_id===me.id?" mine":"");
     const text=document.createElement("div");text.textContent=m.body;
     const time=document.createElement("small");time.textContent=new Date(m.created_at).toLocaleString();
     bubble.append(text,time);$("messages").append(bubble);
   });
   $("messages").scrollTop=$("messages").scrollHeight;
 }
 async function send(e){
   e.preventDefault();if(!selected)return;
   const body=$("messageInput").value.trim();if(!body)return;
   const {error}=await db.from("messages").insert({sender_id:me.id,recipient_id:selected.id,body});
   if(error){alert(error.message);return;}
   $("messageInput").value="";loadMessages();
 }
 async function loadUsers(){
   const {data,error}=await db.from("profiles").select("id,username,email,created_at").order("created_at",{ascending:false});
   $("adminUsers").replaceChildren();if(error){say("adminMessage",error.message);return;}
   (data||[]).forEach(u=>{
     const tr=document.createElement("tr");
     [u.username,u.email,new Date(u.created_at).toLocaleDateString()].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.append(td);});
     const td=document.createElement("td"),b=document.createElement("button");b.className="smallbtn";b.textContent="Delete";b.dataset.delete=u.id;td.append(b);tr.append(td);$("adminUsers").append(tr);
   });
 }
 function debounce(fn,ms){let timer;return(...args)=>{clearTimeout(timer);timer=setTimeout(()=>fn(...args),ms);};}
})();