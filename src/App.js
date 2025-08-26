import React, { useEffect, useMemo, useRef, useState } from "react";

/** JewelBill — Ultra Compact + Auto-Save Customers + History + Print + WhatsApp + CSV */

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const fmt = (n) => inr.format(+n || 0);
const num = (v) => (v === "" || v === null || isNaN(Number(v)) ? 0 : Number(v));
const uid = () => Math.random().toString(36).slice(2, 9);

// localStorage hook
function useLocal(key, initial) {
  const [state, setState] = useState(() => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} }, [key, state]);
  return [state, setState];
}

// helpers
const digits = (s="") => (s.match(/\d+/g)||[]).join("");
const mobileKey = (s="") => digits(s).slice(-10); // stable key = last 10 digits

function nextInvoiceNumber(){
  try {
    const last = Number(localStorage.getItem("jb_last_no") || 0) + 1;
    localStorage.setItem("jb_last_no", String(last));
    return `INV-${String(last).padStart(6,"0")}`;
  } catch { return `INV-${uid().toUpperCase()}`; }
}

export default function App() {
  // Brand
  const [brand] = useLocal("jb_brand", {
    gstin: "09ADJPV8165B4Z2",
    phone: "9335853688",
    nameHi: "जमुना प्रसाद श्रवण कुमार ज्वैलर्स",
    addressHi: "मेन पीपीगंज मार्केट , जसवल चौक",
    bank: { name: "Punjab National Bank", account: "4894002100004367", ifsc: "PUNB0794200", branch: "Pipiganj" },
  });

  // Invoice state
  const today = new Date().toISOString().slice(0, 10);
  const [meta, setMeta] = useLocal("jb_meta", { invoiceNo: nextInvoiceNumber(), date: today, mobile: "+91", taxPercent: 3 });
  const [customer, setCustomer] = useLocal("jb_customer", { name: "", address: "", gstin: "", idno: "" });
  const [items, setItems] = useLocal("jb_items", []);
  const [oldItems, setOldItems] = useLocal("jb_old_items", []);
  const [amountPaid, setAmountPaid] = useLocal("jb_paid", 0);

  // History & customers directory
  const [history, setHistory] = useLocal("jb_history", []);
  const [customers, setCustomers] = useLocal("jb_customers", {}); // { last10: {name,address,gstin,idno} }
  const [openBillNo, setOpenBillNo] = useState("");
  const [showCustomers, setShowCustomers] = useState(false);
  const [custSearch, setCustSearch] = useState("");
  const [selectedCustKey, setSelectedCustKey] = useState(null);

  // Print / PDF root
  const printableRef = useRef(null);

  // Calculations
  const lineAmounts = useMemo(() => items.map((it) => num(it.weight) * num(it.rate)), [items]);
  const subTotal = useMemo(() => lineAmounts.reduce((a, b) => a + b, 0), [lineAmounts]);
  const gstAmt = useMemo(() => (subTotal * num(meta.taxPercent)) / 100, [subTotal, meta.taxPercent]);
  const grandTotal = useMemo(() => subTotal + gstAmt, [subTotal, gstAmt]);
  const oldValueTotal = useMemo(() => oldItems.reduce((a, o) => a + num(o.value), 0), [oldItems]);
  const netPayable = useMemo(() => Math.max(0, grandTotal - oldValueTotal), [grandTotal, oldValueTotal]);
  const balance = useMemo(() => +(netPayable - num(amountPaid)).toFixed(2), [netPayable, amountPaid]);
  const extraPaid = balance < 0 ? Math.abs(balance) : 0;
  const fullyPaid = balance === 0 || extraPaid > 0;

  // Previous invoices for the entered mobile
  const currentKey = mobileKey(meta.mobile);
  const previousInvoices = useMemo(() => {
    if (!currentKey) return [];
    return history.filter(h => mobileKey(h.customer?.mobile) === currentKey).slice(0, 6);
  }, [history, currentKey]);

  // Items
  function addItem() { setItems((x) => [...x, { id: uid(), desc: "", hsn: "", weight: "", rate: "" }]); }
  function updItem(id, f, v) { setItems((xs) => xs.map((i) => i.id === id ? { ...i, [f]: f==="desc"||f==="hsn"?v:(v===""?"":Number(v)) } : i)); }
  function rmItem(id) { setItems((x) => x.filter((i) => i.id !== id)); }

  // Old items
  function addOld() { setOldItems((x) => [...x, { id: uid(), details: "", value: "" }]); }
  function updOld(id,f,v){ setOldItems(xs=>xs.map(o=>o.id===id?{...o,[f]:f==="details"?v:(v===""?"":Number(v))}:o)); }
  function rmOld(id){ setOldItems(x=>x.filter(o=>o.id!==id)); }

  // Save to history (kept) — still stores invoice and refreshes customer
  function saveToHistory() {
    const inv = {
      id: uid(),
      number: meta.invoiceNo,
      date: meta.date,
      customer: { ...customer, mobile: meta.mobile },
      items,
      oldItems,
      totals: { subTotal, gst: gstAmt, grandTotal, oldValueTotal, netPayable, amountPaid: num(amountPaid), balance: Math.max(0,balance), extraPaid },
    };
    setHistory(h => [inv, ...h]);

    const key = currentKey;
    if (key) {
      const updated = { name: customer.name||"", address: customer.address||"", gstin: customer.gstin||"", idno: customer.idno||"" };
      setCustomers((c) => ({ ...c, [key]: updated }));
    }
  }

  // Open bill by Invoice No.
  function openBillByNumber() {
    const inv = history.find((x) => (x.number || "").trim().toLowerCase() === openBillNo.trim().toLowerCase());
    if (!inv) { alert("Bill not found in history."); return; }
    loadInvoice(inv);
    alert("Bill loaded.");
  }

  // Load invoice helper
  function loadInvoice(inv) {
    setMeta((m) => ({ ...m, invoiceNo: inv.number, date: inv.date, mobile: inv.customer?.mobile || "+91" }));
    setCustomer({ name: inv.customer?.name || "", address: inv.customer?.address || "", gstin: inv.customer?.gstin || "", idno: inv.customer?.idno || "" });
    setItems(inv.items || []); setOldItems(inv.oldItems || []);
    setAmountPaid(inv.totals?.amountPaid ?? 0);
  }

  // Keep +91 + auto-fill from directory
  function onMobileChange(v){
    if(!v.startsWith("+91")) v = "+91"+v.replace(/^\+?91/,"");
    setMeta(m=>({...m,mobile:v}));
    const key = mobileKey(v);
    const found = key && customers[key];
    if (found) {
      setCustomer(prev => ({ ...prev, name: found.name||"", address: found.address||"", gstin: found.gstin||"", idno: found.idno||"" }));
    }
  }

  // 🔄 AUTO-SAVE CUSTOMER: whenever mobile (key) and any detail is present/changes
  useEffect(() => {
    const key = currentKey;
    if (!key) return;
    const profile = {
      name: customer.name||"",
      address: customer.address||"",
      gstin: customer.gstin||"",
      idno: customer.idno||""
    };
    // only save if something is non-empty (avoid empty records)
    const hasData = Object.values(profile).some(v => (v||"").trim() !== "");
    if (!hasData) return;

    const existing = customers[key];
    const same = existing &&
      existing.name===profile.name &&
      existing.address===profile.address &&
      existing.gstin===profile.gstin &&
      existing.idno===profile.idno;

    if (!same) {
      setCustomers(c => ({ ...c, [key]: profile }));
    }
  // include dependencies to react to changes; the equality check prevents loops
  }, [currentKey, customer, customers, setCustomers]);

  // PDF generator for WhatsApp attach (Android Chrome)
  async function createPdfBlob() {
    if (!window.html2canvas) await loadScript("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js");
    if (!window.jspdf) await loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");
    const node = printableRef.current;
    const canvas = await window.html2canvas(node,{ scale:2, useCORS:true, backgroundColor:"#fff" });
    const img = canvas.toDataURL("image/png");
    const pdf = new window.jspdf.jsPDF({ unit:"pt", format:"a4" });
    const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
    const ratio = Math.min(pw/canvas.width, ph/canvas.height);
    const w = canvas.width*ratio, h = canvas.height*ratio;
    const x = (pw - w)/2, y = 8;
    pdf.addImage(img, "PNG", x, y, w, h, undefined, "FAST");
    const blob = pdf.output("blob");
    return new File([blob], `${meta.invoiceNo}.pdf`, { type: "application/pdf" });
  }

  // WhatsApp message text
  function buildWhatsappMessage(){
    const P = (k) => inr.format(k);
    if(fullyPaid){
      return `नमस्ते ${customer.name||"ग्राहक"} जी,
आपके बिल ${meta.invoiceNo} दिनांक ${meta.date}:

Sub-Total: ${P(subTotal)}
GST @ ${meta.taxPercent}%: ${P(gstAmt)}
Grand Total: ${P(grandTotal)}
Less: Old Item Value: ${P(oldValueTotal)}
Net Payable: ${P(netPayable)}

पूरा बिल (PDF) संलग्न है।
धन्यवाद — ${brand.nameHi}
Mob: ${brand.phone}
Paid 😊`;
    }
    const b = balance>0?balance:0, ex = extraPaid>0?extraPaid:0;
    return `नमस्ते ${customer.name||"ग्राहक"} जी 🙏
आपके बिल ${meta.invoiceNo} दिनांक ${meta.date}:

Net Payable: ${P(netPayable)}
Amount Paid: ${P(num(amountPaid))}
${b>0?`बकाया राशि: ${P(b)} (आपको और भुगतान करना है)\n`:""}${ex>0?`अतिरिक्त राशि: ${P(ex)} (हमारी तरफ से वापस देना है)\n`:""}
पूरा बिल (PDF) संलग्न है।
धन्यवाद,
${brand.nameHi}
${brand.addressHi}
Mob: ${brand.phone}`;
  }

  // Save -> PDF -> WhatsApp
  async function saveAndShareWhatsApp(){
    saveToHistory();
    const msg=buildWhatsappMessage();
    try{
      const file=await createPdfBlob();
      if(navigator.canShare && navigator.canShare({files:[file]})){
        await navigator.share({ title: meta.invoiceNo, text: msg, files: [file] });
        return;
      }
      window.open(`https://wa.me/${meta.mobile}?text=${encodeURIComponent(msg)}`,"_blank");
    }catch{
      window.open(`https://wa.me/${meta.mobile}?text=${encodeURIComponent(msg)}`,"_blank");
    }
  }

  // Customers panel helpers
  const sCust = custSearch.trim().toLowerCase();
  const customerRows = useMemo(() => {
    const list = Object.entries(customers).map(([key, prof]) => {
      const mobile = "+91" + key;
      const count = history.filter(h => mobileKey(h.customer?.mobile) === key).length;
      return { key, mobile, ...prof, count };
    });
    if (!sCust) return list;
    return list.filter(r =>
      (r.mobile||"").toLowerCase().includes(sCust) ||
      (r.name||"").toLowerCase().includes(sCust) ||
      (r.gstin||"").toLowerCase().includes(sCust) ||
      (r.idno||"").toLowerCase().includes(sCust) ||
      (r.address||"").toLowerCase().includes(sCust)
    );
  }, [customers, history, sCust]);

  function loadCustomerProfile(key){
    const prof = customers[key]; if(!prof) return;
    setMeta(m => ({ ...m, mobile: "+91"+key }));
    setCustomer({ name: prof.name||"", address: prof.address||"", gstin: prof.gstin||"", idno: prof.idno||"" });
    setShowCustomers(false);
  }

  function deleteCustomer(key){
    if(!confirm("Delete this customer profile?")) return;
    const copy = { ...customers }; delete copy[key];
    setCustomers(copy);
    if (selectedCustKey === key) setSelectedCustKey(null);
  }

  function exportCustomersCSV(){
    const headers = ["Mobile","+Name","GSTIN","Aadhaar/PAN","Address","InvoiceCount"];
    const rows = customerRows.map(r => [r.mobile, r.name||"", r.gstin||"", r.idno||"", (r.address||"").replace(/\n/g," "), r.count]);
    downloadCSV([headers, ...rows], "customers.csv");
  }

  function exportBillsCSV(){
    const headers = ["InvoiceNo","Date","CustomerMobile","CustomerName","SubTotal","GST","GrandTotal","OldValue","NetPayable","AmountPaid","Balance","ExtraPaid","ItemLines","OldItemLines"];
    const rows = history.map(h => [
      h.number, h.date, h.customer?.mobile||"", h.customer?.name||"",
      h.totals?.subTotal||0, h.totals?.gst||0, h.totals?.grandTotal||0, h.totals?.oldValueTotal||0,
      h.totals?.netPayable||0, h.totals?.amountPaid||0, h.totals?.balance||0, h.totals?.extraPaid||0,
      (h.items||[]).map(i=>`${i.desc}|${i.hsn}|${i.weight}|${i.rate}`).join(";"),
      (h.oldItems||[]).map(o=>`${o.details}|${o.value}`).join(";")
    ]);
    downloadCSV([headers, ...rows], "invoices.csv");
  }

  function downloadCSV(data, filename){
    const csv = data.map(row => row.map(field => {
      const s = String(field==null?"":field);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
    }).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // Styles (compact)
  const s = {
    page: { fontSize: 11, maxWidth: 820, margin: "0 auto", padding: 6, fontFamily: "system-ui,-apple-system,Segoe UI,Roboto,Noto Sans Devanagari,sans-serif", color:"#111" },
    box: { border: "1px solid #d1d5db", borderRadius: 6, padding: 6, marginBottom: 6 },
    inp: { fontSize: 11, padding: 4, border: "1px solid #d1d5db", borderRadius: 4, width: "100%" },
    table: { width: "100%", borderCollapse: "collapse", fontSize: 10.5 },
    th: { borderBottom: "1px solid #e5e7eb", padding: "3px", textAlign:"left", color:"#374151" },
    td: { borderBottom: "1px solid #f3f4f6", padding: "2px", verticalAlign: "top" },
    small: { fontSize: 10, color: "#6b7280" },
    right: { textAlign: "right" },
    watermark: { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" },
    toolbar: { position: "sticky", bottom: 0, background: "#fff", paddingTop: 6, paddingBottom: 6 },
    btn: { padding: "10px 12px", borderRadius: 8, border: "1px solid #e5e7eb", background: "#111", color: "#fff", fontSize: 12, cursor: "pointer" },
    btnGhost: { padding: "10px 12px", borderRadius: 8, border: "1px solid #e5e7eb", background: "#fff", color: "#111", fontSize: 12, cursor: "pointer" },
    pill: { border: "1px solid #e5e7eb", borderRadius: 999, padding: "2px 8px", fontSize: 10.5, cursor:"pointer" },

    // Customers panel
    overlay: { position:"fixed", inset:0, background:"rgba(0,0,0,.35)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:9999 },
    panel: { width:"min(960px, 96vw)", maxHeight:"86vh", overflow:"auto", background:"#fff", borderRadius:12, padding:12, boxShadow:"0 10px 30px rgba(0,0,0,.2)" },
    row: { display:"grid", gridTemplateColumns:"140px 1fr 120px 130px 1fr 110px 200px", gap:8, alignItems:"center" },
    rowHead: { fontSize:11, fontWeight:700, color:"#374151" },
  };

  return (
    <div style={s.page}>
      {/* Printable region */}
      <div ref={printableRef} style={{ position:"relative" }}>
        {/* Watermark */}
        {fullyPaid && (
          <div style={s.watermark}>
            <div style={{ transform:"rotate(-18deg)", fontSize: 42, fontWeight:800, opacity:.14, color:"#22c55e" }}>PAID 😊</div>
          </div>
        )}

        {/* Header */}
        <div style={s.box}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:10}}>
            <div>GSTIN: {brand.gstin}</div>
            <div style={{fontWeight:800, letterSpacing:.3}}>TAX INVOICE</div>
            <div>Mob: {brand.phone}</div>
          </div>
          <div style={{textAlign:"center",fontWeight:800}}>{brand.nameHi}</div>
          <div style={{textAlign:"center",fontSize:10, color:"#374151"}}>{brand.addressHi}</div>
        </div>

        {/* Customer */}
        <div style={s.box}>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
            <div>
              <div style={s.small}>नाम</div>
              <input style={s.inp} value={customer.name} onChange={e=>setCustomer({...customer,name:e.target.value})}/>
              <div style={{height:4}}/>
              <div style={s.small}>पता</div>
              <textarea style={{...s.inp, minHeight:40}} value={customer.address} onChange={e=>setCustomer({...customer,address:e.target.value})}/>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6, marginTop:4}}>
                <label><div style={s.small}>GSTIN</div><input style={s.inp} value={customer.gstin} onChange={e=>setCustomer({...customer,gstin:e.target.value.toUpperCase()})}/></label>
                <label><div style={s.small}>Aadhaar / PAN</div><input style={s.inp} value={customer.idno} onChange={e=>setCustomer({...customer,idno:e.target.value})}/></label>
              </div>
            </div>
            <div>
              <label><div style={s.small}>Invoice No.</div><input style={s.inp} value={meta.invoiceNo} onChange={e=>setMeta({...meta,invoiceNo:e.target.value})}/></label>
              <div style={{height:4}}/>
              <label><div style={s.small}>Invoice Date</div><input type="date" style={s.inp} value={meta.date} onChange={e=>setMeta({...meta,date:e.target.value})}/></label>
              <div style={{height:4}}/>
              <label><div style={s.small}>Customer Mobile</div>
                <input style={s.inp} value={meta.mobile} onChange={e=>onMobileChange(e.target.value)} placeholder="+91XXXXXXXXXX"/>
              </label>
              {/* Auto-save hint */}
              <div style={{marginTop:6, color:"#16a34a", fontSize:11}}>
                {currentKey && customers[currentKey] ? "✓ Auto-saved customer profile" : "Customer will be auto-saved when you fill details"}
              </div>
            </div>
          </div>

          {/* Previous invoices for this mobile */}
          {previousInvoices.length>0 && (
            <div style={{marginTop:8}}>
              <div style={{fontWeight:700, marginBottom:4}}>Previous bills for {meta.mobile}</div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                {previousInvoices.map((inv)=>(
                  <button key={inv.id} style={s.pill} onClick={()=>loadInvoice(inv)}>
                    {inv.number} • {inv.date}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Items */}
        <div style={s.box}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontWeight:"bold"}}>Items</div>
            <button onClick={addItem} style={s.btnGhost}>+ Add Item</button>
          </div>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>#</th>
                <th style={s.th}>Item Description</th>
                <th style={s.th}>HSN</th>
                <th style={{...s.th, textAlign:"right"}}>Wt (g)</th>
                <th style={{...s.th, textAlign:"right"}}>Rate (₹/g)</th>
                <th style={{...s.th, textAlign:"right"}}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.length===0 && (
                <tr><td style={s.td} colSpan={6}><span style={s.small}>Add items…</span></td></tr>
              )}
              {items.map((it,i)=>{
                const amt=lineAmounts[i]||0;
                return (
                  <tr key={it.id}>
                    <td style={s.td}>{i+1}</td>
                    <td style={s.td}><input style={s.inp} value={it.desc} onChange={e=>updItem(it.id,"desc",e.target.value)} placeholder="Gold Necklace 22K"/></td>
                    <td style={s.td}><input style={s.inp} value={it.hsn} onChange={e=>updItem(it.id,"hsn",e.target.value)} placeholder="7113"/></td>
                    <td style={{...s.td, textAlign:"right"}}><input type="number" style={s.inp} value={it.weight} onChange={e=>updItem(it.id,"weight",e.target.value)}/></td>
                    <td style={{...s.td, textAlign:"right"}}><input type="number" style={s.inp} value={it.rate} onChange={e=>updItem(it.id,"rate",e.target.value)}/></td>
                    <td style={{...s.td, textAlign:"right"}}>{fmt(amt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Old Items */}
        <div style={s.box}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontWeight:"bold"}}>Old Item(s) Received (Exchange)</div>
            <button onClick={addOld} style={s.btnGhost}>+ Add Old</button>
          </div>
          {oldItems.length===0 && <div style={s.small}>Add details like “पुरानी रिंग 5g @ ₹5800/g” and its value.</div>}
          {oldItems.map(o=>(
            <div key={o.id} style={{display:"grid",gridTemplateColumns:"1fr 160px auto",gap:6,alignItems:"center",marginTop:4}}>
              <input style={s.inp} value={o.details} onChange={e=>updOld(o.id,"details",e.target.value)} placeholder="Details (free text)"/>
              <input type="number" style={s.inp} value={o.value} onChange={e=>updOld(o.id,"value",e.target.value)} placeholder="Value (₹)"/>
              <button onClick={()=>rmOld(o.id)} style={s.btnGhost}>Remove</button>
            </div>
          ))}
          <div style={{textAlign:"right", marginTop:4, fontWeight:600}}>Total Old Value: {fmt(oldValueTotal)}</div>
        </div>

        {/* Totals */}
        <div style={s.box}>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr", gap:6}}>
            <div>
              <div>Sub-Total: {fmt(subTotal)}</div>
              <div>GST @ {meta.taxPercent}%: {fmt(gstAmt)}</div>
              <div style={{fontWeight:600}}>Grand Total: {fmt(grandTotal)}</div>
              <div style={{fontWeight:600}}>Less: Old Item Value: {fmt(oldValueTotal)}</div>
              <div style={{fontWeight:800}}>Net Payable: {fmt(netPayable)}</div>
            </div>
            <div>
              <div>Amount Paid / Advance</div>
              <input type="number" style={s.inp} value={amountPaid} onChange={e=>setAmountPaid(e.target.value)}/>
              {balance>0 && <div style={{color:"#b45309"}}><b>Balance Left:</b> {fmt(balance)}</div>}
              {extraPaid>0 && <div style={{color:"#16a34a"}}><b>Extra Paid:</b> {fmt(extraPaid)}</div>}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={s.box}>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr", gap:6}}>
            <div>
              <div style={{fontWeight:700, marginBottom:4}}>Bank Details</div>
              <div>Bank: {brand.bank.name}</div>
              <div>A/c No.: {brand.bank.account}</div>
              <div>IFSC: {brand.bank.ifsc}</div>
              <div>Branch: {brand.bank.branch}</div>
            </div>
            <div>
              <div style={{fontWeight:700, marginBottom:4}}>Terms & Conditions</div>
              <ul style={{margin:0, paddingLeft:16}}>
                <li style={s.small}>टूट-फूट पर कोई गारंटी नहीं, गारंटी केवल प्योरिटी की है।</li>
                <li style={s.small}>सामान वापस नहीं होगा; बिल सहित 7 दिनों में केवल एक्सचेंज।</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky bottom toolbar */}
      <div className="no-print" style={{...s.toolbar, borderTop:"1px solid #e5e7eb"}}>
        <div style={{display:"grid", gridTemplateColumns:"1fr auto auto auto", gap:8, alignItems:"center"}}>
          <div style={{display:"flex", gap:6, alignItems:"center"}}>
            <input style={{...s.inp, maxWidth:180}} placeholder="Open Bill No." value={openBillNo} onChange={e=>setOpenBillNo(e.target.value)} />
            <button style={s.btnGhost} onClick={openBillByNumber}>📂 Open</button>
          </div>
          <button style={s.btnGhost} onClick={()=>setShowCustomers(true)}>👥 Customers</button>
          <button style={s.btnGhost} onClick={()=>window.print()}>🖨️ Print / Save PDF</button>
          <button style={s.btn} onClick={saveAndShareWhatsApp}>💬 Save & Share via WhatsApp</button>
        </div>
      </div>

      {/* Customers Panel */}
      {showCustomers && (
        <div style={s.overlay} onClick={(e)=>{ if(e.target===e.currentTarget) setShowCustomers(false); }}>
          <div style={s.panel}>
            <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8}}>
              <h3 style={{margin:0}}>Customers</h3>
              <div style={{display:"flex", gap:8}}>
                <input style={{...s.inp, width:240}} placeholder="Search name, mobile, GSTIN, PAN/Aadhaar, address" value={custSearch} onChange={e=>setCustSearch(e.target.value)} />
                <button style={s.btnGhost} onClick={exportCustomersCSV}>⬇️ Export Customers CSV</button>
                <button style={s.btnGhost} onClick={exportBillsCSV}>⬇️ Export Bills CSV</button>
                <button style={s.btn} onClick={()=>setShowCustomers(false)}>✖ Close</button>
              </div>
            </div>

            {/* Table header */}
            <div style={{...s.row, ...s.rowHead, borderBottom:"1px solid #e5e7eb", paddingBottom:6, marginBottom:6}}>
              <div>Mobile</div>
              <div>Name</div>
              <div>GSTIN</div>
              <div>Aadhaar/PAN</div>
              <div>Address</div>
              <div>Bills</div>
              <div>Actions</div>
            </div>

            {/* Rows */}
            <div style={{display:"flex", flexDirection:"column", gap:6}}>
              {customerRows.length === 0 && <div style={s.small}>No customers yet.</div>}
              {customerRows.map(r => (
                <div key={r.key} style={{...s.row, alignItems:"start"}}>
                  <div>{r.mobile}</div>
                  <div>{r.name||"-"}</div>
                  <div>{r.gstin||"-"}</div>
                  <div>{r.idno||"-"}</div>
                  <div style={{whiteSpace:"pre-wrap"}}>{r.address||"-"}</div>
                  <div>{r.count}</div>
                  <div style={{display:"flex", gap:6, flexWrap:"wrap"}}>
                    <button style={s.btnGhost} onClick={()=>{ setSelectedCustKey(r.key); loadCustomerProfile(r.key); }}>Load Profile</button>
                    <button style={s.btnGhost} onClick={()=>setSelectedCustKey(k=>k===r.key?null:r.key)}>{selectedCustKey===r.key?"Hide Bills":"View Bills"}</button>
                    <button style={{...s.btnGhost, color:"#b91c1c", borderColor:"#fecaca"}} onClick={()=>deleteCustomer(r.key)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>

            {/* Selected customer's invoices */}
            {selectedCustKey && (
              <div style={{marginTop:12}}>
                <div style={{fontWeight:700, marginBottom:6}}>Bills for +91{selectedCustKey}</div>
                <div style={{display:"flex", flexWrap:"wrap", gap:6}}>
                  {history.filter(h=>mobileKey(h.customer?.mobile)===selectedCustKey).map(inv=>(
                    <button key={inv.id} style={s.pill} onClick={()=>loadInvoice(inv)}>
                      {inv.number} • {inv.date}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Print tweaks */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          input, textarea, select, button { appearance: none; border: none; padding: 0; }
          @page { margin: 8mm; }
        }
        button:hover{ opacity:.95 }
      `}</style>
    </div>
  );
}

async function loadScript(src){
  await new Promise((res,rej)=>{
    const s=document.createElement("script");
    s.src=src; s.onload=res; s.onerror=rej;
    document.body.appendChild(s);
  });
}
