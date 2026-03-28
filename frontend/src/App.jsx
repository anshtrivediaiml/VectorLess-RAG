import { useState, useRef, useEffect, useCallback, useMemo, useReducer } from "react";

const API = "http://localhost:8000";

// ─────────────────────────────────────────────────────────────────
//  DESIGN SYSTEM — "Deep Slate / Obsidian" with Crimson accents
//  DM Mono + Figtree — precision meets warmth
// ─────────────────────────────────────────────────────────────────
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,300;0,400;0,500;1,400&family=Figtree:wght@300;400;500;600;700;800;900&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg:        #07080a;
    --bg1:       #0a0b0e;
    --bg2:       #0d0f13;
    --surface:   #101318;
    --surface2:  #141820;
    --glass:     rgba(255,255,255,0.025);
    --glass2:    rgba(255,255,255,0.05);
    --glass3:    rgba(255,255,255,0.08);
    --border:    rgba(255,255,255,0.06);
    --border2:   rgba(255,255,255,0.11);
    --border3:   rgba(255,255,255,0.16);

    /* Accent palette */
    --crimson:   #e63946;
    --crimson2:  #ff6b6b;
    --crim-dim:  rgba(230,57,70,0.1);
    --crim-glow: rgba(230,57,70,0.2);
    --cyan:      #22d3ee;
    --cyan-dim:  rgba(34,211,238,0.08);
    --gold:      #f59e0b;
    --gold-dim:  rgba(245,158,11,0.1);
    --violet:    #8b5cf6;
    --green:     #10b981;
    --rose:      #fb7185;
    --sky:       #38bdf8;

    /* Text */
    --text:      #94a3b8;
    --text2:     #475569;
    --text3:     #2d3748;
    --white:     #f1f5f9;
    --white2:    #e2e8f0;

    /* Fonts */
    --mono:    'DM Mono', 'Fira Code', monospace;
    --body:    'Figtree', system-ui, sans-serif;

    /* Shape */
    --r:    8px;
    --r-sm: 5px;
    --r-lg: 14px;
    --r-xl: 20px;
  }

  html, body { height: 100%; overflow: hidden; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: var(--body);
    font-size: 14px;
    line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }

  ::-webkit-scrollbar { width: 3px; height: 3px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 99px; }

  /* Noise grain */
  body::before {
    content: '';
    position: fixed; inset: 0; z-index: 900; pointer-events: none;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.035'/%3E%3C/svg%3E");
    opacity: 0.4; mix-blend-mode: overlay;
  }

  /* Ambient top glow */
  body::after {
    content: '';
    position: fixed; top: -30%; left: 20%; right: 20%; height: 50vh;
    z-index: 0; pointer-events: none;
    background: radial-gradient(ellipse, rgba(230,57,70,0.035) 0%, transparent 70%);
  }

  @keyframes fadeUp   { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:none} }
  @keyframes fadeIn   { from{opacity:0} to{opacity:1} }
  @keyframes scaleIn  { from{opacity:0;transform:scale(0.94)} to{opacity:1;transform:scale(1)} }
  @keyframes slideR   { from{transform:translateX(100%);opacity:0} to{transform:none;opacity:1} }
  @keyframes blink    { 50%{opacity:0} }
  @keyframes spin     { to{transform:rotate(360deg)} }
  @keyframes pulse    { 0%,100%{opacity:1} 50%{opacity:0.3} }
  @keyframes toast    { from{opacity:0;transform:translateX(20px)} to{opacity:1;transform:none} }
  @keyframes barFill  { from{width:0%} to{width:100%} }
  @keyframes shimmer  { from{background-position:200% 0} to{background-position:-200% 0} }
  @keyframes breathe  { 0%,100%{box-shadow:0 0 0 0 rgba(230,57,70,0)} 50%{box-shadow:0 0 0 6px rgba(230,57,70,0.12)} }

  .fade-up   { animation: fadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both; }
  .fade-in   { animation: fadeIn 0.3s ease both; }
  .scale-in  { animation: scaleIn 0.35s cubic-bezier(0.16,1,0.3,1) both; }
  .blink-cur { display:inline-block;width:2px;height:13px;background:var(--crimson);
               margin-left:3px;vertical-align:text-bottom;border-radius:1px;
               animation:blink 1s step-end infinite; }
  .spin      { display:inline-block; animation:spin 1s linear infinite; }
  .pulse-txt { animation:pulse 1.5s ease-in-out infinite; }
  .breathe   { animation:breathe 2s ease-in-out infinite; }
  .shimmer   { background:linear-gradient(90deg,var(--glass) 25%,var(--glass2) 50%,var(--glass) 75%);
               background-size:400% 100%; animation:shimmer 1.8s ease-in-out infinite; }

  input, textarea, button, select { font-family: var(--body); }
  textarea { resize: none; }
  button { cursor: pointer; }
  *:focus-visible { outline: 2px solid var(--crimson); outline-offset: 2px; border-radius: var(--r-sm); }

  /* Reusable button classes */
  .btn {
    display: inline-flex; align-items: center; gap: 6px;
    border-radius: var(--r-sm); font-size: 11px;
    font-family: var(--mono); font-weight: 500;
    padding: 5px 12px; transition: all 0.15s;
    border: 1px solid var(--border2); letter-spacing: 0.03em;
    background: var(--glass); color: var(--text2);
  }
  .btn:hover { color: var(--white); border-color: var(--border3); background: var(--glass2); }
  .btn:disabled { opacity: 0.3; cursor: not-allowed; }

  .btn-primary {
    background: var(--crimson); border-color: var(--crimson);
    color: #fff; font-weight: 700;
  }
  .btn-primary:hover { background: var(--crimson2); border-color: var(--crimson2);
    transform: translateY(-1px); box-shadow: 0 4px 18px var(--crim-glow); }
  .btn-primary:active { transform: none; }
  .btn-primary:disabled { background: var(--glass2); border-color: var(--border); color: var(--text2); transform: none; box-shadow: none; }

  .btn-danger { border-color: rgba(251,113,133,0.3); color: var(--rose); }
  .btn-danger:hover { background: rgba(251,113,133,0.08); border-color: var(--rose); color: var(--rose); }

  /* Tag chip */
  .chip {
    display: inline-flex; align-items: center;
    border-radius: 4px; padding: 1px 7px;
    font-size: 9px; font-family: var(--mono);
    line-height: 2; white-space: nowrap;
    border: 1px solid transparent;
  }
`;

// ─────────────────────────────────────────────────────────────────
//  Constants
// ─────────────────────────────────────────────────────────────────
const FILE_META = {
  ".pdf":  { color: "#fb7185", badge: "PDF"  },
  ".docx": { color: "#38bdf8", badge: "DOCX" },
  ".doc":  { color: "#818cf8", badge: "DOC"  },
  ".txt":  { color: "#10b981", badge: "TXT"  },
  ".md":   { color: "#a78bfa", badge: "MD"   },
  ".csv":  { color: "#f59e0b", badge: "CSV"  },
};
const ACCEPTED   = Object.keys(FILE_META);
const ACCEPT_STR = ACCEPTED.join(",");

const CTYPE_COLOR = {
  introduction:"#38bdf8", definition:"#22d3ee", explanation:"#22d3ee",
  example:"#10b981", conclusion:"#f59e0b", data:"#f59e0b",
  procedure:"#8b5cf6", comparison:"#e879f9", narrative:"#fb7185",
};
const SENTIMENT_COLOR = { positive:"#10b981", neutral:"#94a3b8", negative:"#fb7185", mixed:"#f59e0b" };
const LEVEL_COLOR     = { basic:"#10b981", intermediate:"#38bdf8", advanced:"#8b5cf6" };

const ext_   = (f) => ("." + f.split(".").pop()).toLowerCase();
const fmeta_ = (f) => FILE_META[ext_(f)] || { color:"#475569", badge:"?" };
const num_   = (n) => (n||0).toLocaleString();
const pct_   = (n,t) => t ? Math.round((n/t)*100) : 0;

// ─────────────────────────────────────────────────────────────────
//  Toast system
// ─────────────────────────────────────────────────────────────────
const _toastListeners = [];
const toast = {
  success: msg => _toastListeners.forEach(fn => fn({ type:"success", msg, id:Date.now() })),
  error:   msg => _toastListeners.forEach(fn => fn({ type:"error",   msg, id:Date.now() })),
  info:    msg => _toastListeners.forEach(fn => fn({ type:"info",    msg, id:Date.now() })),
};

function Toasts() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const fn = t => {
      setItems(p => [...p, t]);
      setTimeout(() => setItems(p => p.filter(x => x.id !== t.id)), 3800);
    };
    _toastListeners.push(fn);
    return () => { const i = _toastListeners.indexOf(fn); if (i>=0) _toastListeners.splice(i,1); };
  }, []);
  const col = { success:"#10b981", error:"#fb7185", info:"#38bdf8" };
  const ico = { success:"✓", error:"✕", info:"·" };
  return (
    <div style={{ position:"fixed",bottom:20,right:20,zIndex:9999,display:"flex",flexDirection:"column",gap:8,pointerEvents:"none" }}>
      {items.map(t => (
        <div key={t.id} style={{
          display:"flex",alignItems:"center",gap:10,
          padding:"9px 14px",borderRadius:"var(--r)",
          background:"var(--surface2)",border:`1px solid ${col[t.type]}30`,
          boxShadow:`0 4px 24px rgba(0,0,0,0.4),0 0 0 1px ${col[t.type]}20`,
          animation:"toast 0.3s cubic-bezier(0.16,1,0.3,1) both",
          fontFamily:"var(--mono)",fontSize:11,color:"var(--white2)",minWidth:220,maxWidth:360,
        }}>
          <span style={{ width:16,height:16,borderRadius:"50%",flexShrink:0,
            background:col[t.type]+"20",color:col[t.type],display:"flex",
            alignItems:"center",justifyContent:"center",fontSize:8,fontWeight:900 }}>
            {ico[t.type]}
          </span>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Atoms
// ─────────────────────────────────────────────────────────────────
const Chip = ({ text, color="var(--cyan)", size=9 }) => (
  <span className="chip" style={{ background:color+"18",color,borderColor:color+"30",fontSize:size }}>{text}</span>
);

const Badge = ({ text, color }) => (
  <span style={{ fontSize:8,fontWeight:700,fontFamily:"var(--mono)",
    background:color+"18",color,border:`1px solid ${color}30`,
    borderRadius:3,padding:"1px 6px",letterSpacing:"0.05em",whiteSpace:"nowrap" }}>{text}</span>
);

const Divider = ({ label }) => (
  <div style={{ display:"flex",alignItems:"center",gap:8,margin:"14px 0 10px" }}>
    <div style={{ flex:1,height:1,background:"var(--border)" }} />
    {label && <span style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.12em",flexShrink:0 }}>{label}</span>}
    <div style={{ flex:1,height:1,background:"var(--border)" }} />
  </div>
);

const Dot = ({ color="var(--green)", glow=false }) => (
  <span style={{ width:6,height:6,borderRadius:"50%",background:color,display:"inline-block",flexShrink:0,
    boxShadow:glow?`0 0 6px ${color}`:"none" }} />
);

// ─────────────────────────────────────────────────────────────────
//  Mini bar chart for analytics
// ─────────────────────────────────────────────────────────────────
function MiniBar({ label, value, total, color="#e63946", height=6 }) {
  const w = pct_(value, total);
  return (
    <div style={{ marginBottom:8 }}>
      <div style={{ display:"flex",justifyContent:"space-between",marginBottom:3 }}>
        <span style={{ fontSize:10,color:"var(--text)",fontFamily:"var(--mono)" }}>{label}</span>
        <span style={{ fontSize:10,color:color,fontFamily:"var(--mono)",fontWeight:600 }}>{value} <span style={{ color:"var(--text2)",fontWeight:400 }}>({w}%)</span></span>
      </div>
      <div style={{ height,background:"var(--glass2)",borderRadius:99,overflow:"hidden" }}>
        <div style={{ height:"100%",width:`${w}%`,background:color,borderRadius:99,
          transition:"width 0.6s cubic-bezier(0.16,1,0.3,1)",opacity:0.85 }} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Analytics panel
// ─────────────────────────────────────────────────────────────────
function Analytics({ data }) {
  if (!data || data.empty) return (
    <div style={{ textAlign:"center",padding:"60px 20px",color:"var(--text2)" }}>
      <div style={{ fontSize:32,opacity:0.1,marginBottom:12 }}>◈</div>
      <div style={{ fontSize:12 }}>No analytics yet — upload and index documents first</div>
    </div>
  );

  const ctTotal   = Object.values(data.content_type_dist||{}).reduce((a,b)=>a+b,0);
  const sentTotal = Object.values(data.sentiment_dist||{}).reduce((a,b)=>a+b,0);
  const lvlTotal  = Object.values(data.reading_level_dist||{}).reduce((a,b)=>a+b,0);

  return (
    <div style={{ padding:"16px 18px",overflowY:"auto",height:"100%",display:"flex",flexDirection:"column",gap:16 }} className="fade-in">
      {/* Overview cards */}
      <div style={{ display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8 }}>
        {[
          { label:"TOTAL PAGES",  value:num_(data.total_pages),     color:"var(--crimson)" },
          { label:"DOCUMENTS",    value:num_(data.total_documents),  color:"var(--cyan)"    },
          { label:"TOTAL WORDS",  value:num_(data.total_words),      color:"var(--gold)"    },
        ].map(c => (
          <div key={c.label} style={{ padding:"12px 14px",background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",textAlign:"center" }}>
            <div style={{ fontSize:20,fontWeight:800,color:c.color,fontFamily:"var(--body)",letterSpacing:"-0.02em",lineHeight:1 }}>{c.value}</div>
            <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:4,letterSpacing:"0.1em" }}>{c.label}</div>
          </div>
        ))}
      </div>

      {/* Content type dist */}
      <div style={{ background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"14px 16px" }}>
        <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:12 }}>CONTENT TYPE DISTRIBUTION</div>
        {Object.entries(data.content_type_dist||{}).map(([k,v]) => (
          <MiniBar key={k} label={k} value={v} total={ctTotal} color={CTYPE_COLOR[k]||"var(--text2)"} />
        ))}
      </div>

      {/* Sentiment + Reading level */}
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8 }}>
        <div style={{ background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"14px 16px" }}>
          <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:10 }}>SENTIMENT</div>
          {Object.entries(data.sentiment_dist||{}).map(([k,v]) => (
            <MiniBar key={k} label={k} value={v} total={sentTotal} color={SENTIMENT_COLOR[k]||"var(--text2)"} height={5} />
          ))}
        </div>
        <div style={{ background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"14px 16px" }}>
          <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:10 }}>READING LEVEL</div>
          {Object.entries(data.reading_level_dist||{}).map(([k,v]) => (
            <MiniBar key={k} label={k} value={v} total={lvlTotal} color={LEVEL_COLOR[k]||"var(--text2)"} height={5} />
          ))}
        </div>
      </div>

      {/* Word count histogram */}
      <div style={{ background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"14px 16px" }}>
        <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:10 }}>WORDS PER PAGE (HISTOGRAM)</div>
        <div style={{ display:"flex",alignItems:"flex-end",gap:4,height:60 }}>
          {Object.entries(data.word_count_histogram||{}).map(([k,v]) => {
            const max = Math.max(...Object.values(data.word_count_histogram));
            const h   = max ? Math.round((v/max)*100) : 0;
            return (
              <div key={k} style={{ flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:4 }}>
                <div style={{ width:"100%",height:`${h}%`,minHeight:v?2:0,background:"var(--crimson)",borderRadius:3,opacity:0.7,transition:"height 0.5s" }} />
                <span style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",whiteSpace:"nowrap" }}>{k}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top keywords */}
      {data.top_keywords?.length > 0 && (
        <div style={{ background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"14px 16px" }}>
          <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:10 }}>TOP KEYWORDS</div>
          <div style={{ display:"flex",flexWrap:"wrap",gap:5 }}>
            {data.top_keywords.slice(0,16).map(({word,count}) => (
              <div key={word} style={{ display:"flex",alignItems:"center",gap:4,
                padding:"2px 8px",borderRadius:"var(--r-sm)",border:"1px solid var(--border2)",background:"var(--glass2)" }}>
                <span style={{ fontSize:10,color:"var(--white2)",fontFamily:"var(--mono)" }}>{word}</span>
                <span style={{ fontSize:8,color:"var(--crimson)",fontFamily:"var(--mono)",fontWeight:700 }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Pipeline stepper
// ─────────────────────────────────────────────────────────────────
const STEPS = [
  { key:"retrieve", n:"01", label:"Retrieve", hint:"LLM selects page IDs" },
  { key:"fetch",    n:"02", label:"Fetch",    hint:"O(1) dict lookup"     },
  { key:"generate", n:"03", label:"Generate", hint:"mistral streaming"    },
];

function PipelineMini({ active }) {
  const order = STEPS.map(s=>s.key);
  const ai    = order.indexOf(active);
  if (!active) return null;
  return (
    <div style={{ display:"flex",gap:6,alignItems:"center",padding:"6px 10px",
      background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r)",
      marginBottom:6 }}>
      {STEPS.map((s,i) => {
        const done = ai > i;
        const cur  = active === s.key;
        return (
          <div key={s.key} style={{ display:"flex",alignItems:"center",gap:4 }}>
            <div style={{
              width:16,height:16,borderRadius:"50%",flexShrink:0,
              background: done?"var(--green)":cur?"var(--crimson)":"var(--glass2)",
              border:`1px solid ${done?"var(--green)":cur?"var(--crimson)":"var(--border)"}`,
              display:"flex",alignItems:"center",justifyContent:"center",
              fontSize:6,fontWeight:900,color:done||cur?"#fff":"var(--text2)",
              fontFamily:"var(--mono)",transition:"all 0.2s",
              boxShadow:cur?"0 0 8px var(--crim-glow)":"none",
            }}>{done?"✓":s.n}</div>
            <span style={{ fontSize:9,color:cur?"var(--crimson)":done?"var(--green)":"var(--text2)",fontFamily:"var(--mono)",transition:"color 0.2s" }}>{s.label}</span>
            {i < STEPS.length-1 && <span style={{ color:"var(--text3)",fontSize:8,marginLeft:2 }}>→</span>}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Page card (Explorer)
// ─────────────────────────────────────────────────────────────────
function PageCard({ page, highlight }) {
  const [open, setOpen] = useState(false);
  const ctCol = CTYPE_COLOR[page.content_type] || "var(--text2)";
  const sentCol = SENTIMENT_COLOR[page.sentiment] || "var(--text2)";
  return (
    <div style={{
      border:`1px solid ${highlight?"rgba(230,57,70,0.4)":open?"var(--border2)":"var(--border)"}`,
      borderRadius:"var(--r)", overflow:"hidden",
      background: highlight?"rgba(230,57,70,0.04)":"var(--surface)",
      transition:"all 0.15s",
    }}>
      <div onClick={()=>setOpen(o=>!o)} style={{ display:"flex",alignItems:"center",gap:8,padding:"10px 13px",cursor:"pointer",userSelect:"none" }}>
        <Chip text={page.page_id} color="var(--crimson)" size={8} />
        <Chip text={page.doc_page} color="var(--text2)" size={8} />
        {page.content_type && <Badge text={page.content_type} color={ctCol} />}
        {page.sentiment && page.sentiment!=="neutral" && <Badge text={page.sentiment} color={sentCol} />}
        <span style={{ flex:1,fontSize:11,color:"var(--white2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontWeight:500 }}>
          {page.summary?.slice(0,90)||page.raw_text?.slice(0,80)}
        </span>
        <span style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",flexShrink:0 }}>{num_(page.word_count)}w</span>
        <span style={{ fontSize:9,color:"var(--text3)",transform:open?"rotate(180deg)":"none",transition:"transform 0.2s",flexShrink:0 }}>⌄</span>
      </div>
      {open && (
        <div style={{ borderTop:"1px solid var(--border)",padding:"12px 13px" }} className="fade-up">
          <div style={{ display:"flex",flexWrap:"wrap",gap:4,marginBottom:8 }}>
            {(page.main_topics||[]).map(t=><Chip key={t} text={t} color="var(--sky)" size={8} />)}
            {(page.keywords||[]).map(k=><Badge key={k} text={k} color="var(--text2)" />)}
          </div>
          {page.summary && (
            <div style={{ fontSize:11,color:"var(--text)",lineHeight:1.75,marginBottom:10,borderLeft:"2px solid var(--crimson)",paddingLeft:10,fontStyle:"italic" }}>
              {page.summary}
            </div>
          )}
          <div style={{ fontSize:10,color:"var(--text)",lineHeight:1.8,background:"var(--bg1)",
            border:"1px solid var(--border)",borderRadius:"var(--r-sm)",padding:"9px 11px",
            whiteSpace:"pre-wrap",fontFamily:"var(--mono)",maxHeight:200,overflowY:"auto" }}>
            {page.raw_text}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Explorer drawer
// ─────────────────────────────────────────────────────────────────
function Explorer({ open, onClose, docs, allPages, highlightIds=[] }) {
  const [selDoc, setSelDoc] = useState("__all__");
  const [search, setSearch] = useState("");
  const inputRef = useRef(null);

  useEffect(() => { if (open) setTimeout(()=>inputRef.current?.focus(),120); else setSearch(""); }, [open]);
  useEffect(() => {
    const fn = e => { if (e.key==="Escape") onClose(); };
    if (open) window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [open, onClose]);

  const pool     = selDoc==="__all__" ? allPages : allPages.filter(p=>p.doc_id===selDoc);
  const filtered = useMemo(() => {
    if (!search.trim()) return pool;
    const q = search.toLowerCase();
    return pool.filter(p =>
      p.raw_text?.toLowerCase().includes(q)||
      p.summary?.toLowerCase().includes(q)||
      (p.main_topics||[]).some(t=>t.toLowerCase().includes(q))
    );
  }, [pool, search]);

  return (
    <div style={{ position:"fixed",inset:0,zIndex:500,background:"rgba(7,8,10,0.85)",
      display:open?"flex":"none",justifyContent:"flex-end",backdropFilter:"blur(6px)" }}
      onClick={onClose}
    >
      <div onClick={e=>e.stopPropagation()} style={{
        width:"min(860px,95vw)",height:"100%",
        background:"var(--surface)",borderLeft:"1px solid var(--border2)",
        display:"flex",flexDirection:"column",overflow:"hidden",
        animation:open?"slideR 0.35s cubic-bezier(0.16,1,0.3,1) both":"none",
      }}>
        <div style={{ padding:"16px 20px",borderBottom:"1px solid var(--border)",
          display:"flex",alignItems:"center",gap:12,flexShrink:0,background:"var(--glass)" }}>
          <div>
            <div style={{ fontFamily:"var(--mono)",fontSize:10,fontWeight:700,color:"var(--crimson)",letterSpacing:"0.1em" }}>PAGE EXPLORER</div>
            <div style={{ fontSize:9,color:"var(--text2)",marginTop:1 }}>{filtered.length} of {allPages.length} pages</div>
          </div>
          <div style={{ flex:1 }} />
          <input ref={inputRef} value={search} onChange={e=>setSearch(e.target.value)}
            placeholder="Search pages…"
            style={{ background:"var(--bg2)",border:"1px solid var(--border2)",borderRadius:"var(--r-sm)",
              color:"var(--white)",fontSize:12,padding:"6px 12px",outline:"none",width:220,fontFamily:"var(--mono)" }} />
          <button onClick={onClose} className="btn">ESC ✕</button>
        </div>

        <div style={{ padding:"8px 20px",borderBottom:"1px solid var(--border)",flexShrink:0,display:"flex",gap:5,overflowX:"auto" }}>
          {[{doc_id:"__all__",label:"All",total_pages:allPages.length},...docs.map(d=>({...d,label:d.doc_id}))].map(d=>{
            const sel = d.doc_id==="__all__"?selDoc==="__all__":selDoc===d.doc_id;
            return (
              <button key={d.doc_id} onClick={()=>setSelDoc(d.doc_id)} style={{
                padding:"4px 10px",borderRadius:"var(--r-sm)",cursor:"pointer",
                fontSize:9,fontFamily:"var(--mono)",flexShrink:0,
                background:sel?"rgba(230,57,70,0.12)":"transparent",
                border:`1px solid ${sel?"rgba(230,57,70,0.4)":"var(--border)"}`,
                color:sel?"var(--crimson)":"var(--text2)",transition:"all 0.15s",
              }}>{d.label} ({d.total_pages}p)</button>
            );
          })}
        </div>

        <div style={{ flex:1,overflowY:"auto",padding:"12px 20px",display:"flex",flexDirection:"column",gap:6 }}>
          {filtered.length===0
            ? <div style={{ textAlign:"center",padding:"60px 0",color:"var(--text2)",fontSize:12 }}>No pages match</div>
            : filtered.map(p=><PageCard key={p.page_id} page={p} highlight={highlightIds.includes(p.page_id)} />)
          }
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Retrieval trace
// ─────────────────────────────────────────────────────────────────
function RetrievalTrace({ meta, onViewPages }) {
  const [open, setOpen] = useState(false);
  if (!meta) return null;
  const { retrieved_pages=[], reasoning, total_corpus_pages, docs_searched, cache_hit } = meta;
  return (
    <div style={{ border:"1px solid rgba(34,211,238,0.18)",borderRadius:"var(--r)",overflow:"hidden",marginBottom:8 }}>
      <div onClick={()=>setOpen(o=>!o)} style={{
        display:"flex",alignItems:"center",gap:8,padding:"7px 12px",
        background:"rgba(34,211,238,0.04)",cursor:"pointer",userSelect:"none",
      }}>
        <Dot color="var(--cyan)" glow />
        <span style={{ fontSize:8,fontFamily:"var(--mono)",color:"var(--cyan)",letterSpacing:"0.1em",fontWeight:700 }}>RETRIEVAL</span>
        {cache_hit && <Badge text="CACHED" color="var(--gold)" />}
        <span style={{ fontSize:9,color:"var(--text2)" }}>{retrieved_pages.length} pages · {docs_searched} doc(s) · {total_corpus_pages} total</span>
        <div style={{ flex:1,display:"flex",gap:3,flexWrap:"wrap" }}>
          {retrieved_pages.slice(0,5).map(p=><Chip key={p.page_id} text={p.page_id} color="var(--cyan)" size={8} />)}
        </div>
        <button onClick={e=>{e.stopPropagation();onViewPages(meta.retrieved_page_ids);}} className="btn" style={{ fontSize:8,padding:"2px 7px",flexShrink:0 }}>view ↗</button>
        <span style={{ fontSize:9,color:"var(--text3)",transform:open?"rotate(180deg)":"none",transition:"transform 0.2s" }}>⌄</span>
      </div>
      {open && (
        <div style={{ padding:"12px 13px",borderTop:"1px solid var(--border)" }} className="fade-up">
          {reasoning && (
            <div style={{ fontSize:11,color:"var(--text)",fontStyle:"italic",
              borderLeft:"2px solid var(--crimson)",paddingLeft:10,marginBottom:12,lineHeight:1.7 }}>
              {reasoning}
            </div>
          )}
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            {retrieved_pages.map(p=>{
              const ctc = CTYPE_COLOR[p.content_type]||"var(--text2)";
              return (
                <div key={p.page_id} style={{ padding:"9px 11px",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",background:"var(--glass)" }}>
                  <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:5,flexWrap:"wrap" }}>
                    <Chip text={p.page_id} color="var(--cyan)" size={8} />
                    <span style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)" }}>{p.filename}</span>
                    {p.content_type && <Badge text={p.content_type} color={ctc} />}
                    {p.sentiment && p.sentiment!=="neutral" && <Badge text={p.sentiment} color={SENTIMENT_COLOR[p.sentiment]||"var(--text2)"} />}
                    <span style={{ fontSize:8,color:"var(--text3)",marginLeft:"auto",fontFamily:"var(--mono)" }}>~{num_(p.word_count)}w</span>
                  </div>
                  {p.summary && <div style={{ fontSize:11,color:"var(--text)",lineHeight:1.7,marginBottom:5 }}>{p.summary}</div>}
                  {p.snippet && (
                    <div style={{ fontSize:9,color:"var(--text2)",lineHeight:1.65,fontFamily:"var(--mono)",
                      background:"var(--bg1)",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",
                      padding:"6px 8px",whiteSpace:"pre-wrap" }}>{p.snippet}</div>
                  )}
                  <div style={{ display:"flex",flexWrap:"wrap",gap:3,marginTop:5 }}>
                    {(p.main_topics||[]).map(t=><Chip key={t} text={t} color="var(--sky)" size={8} />)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Message renderer with copy button
// ─────────────────────────────────────────────────────────────────
function MarkdownLite({ text }) {
  const parts = text.split(/(```[\s\S]*?```|`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <span>
      {parts.map((p,i) => {
        if (p.startsWith("```")) {
          const code = p.replace(/^```[a-z]*\n?/,"").replace(/\n?```$/,"");
          return <code key={i} style={{ display:"block",fontFamily:"var(--mono)",fontSize:10,
            background:"var(--bg1)",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",
            padding:"8px 11px",margin:"6px 0",whiteSpace:"pre-wrap",color:"var(--text)" }}>{code}</code>;
        }
        if (p.startsWith("`")&&!p.startsWith("```")) {
          return <code key={i} style={{ fontFamily:"var(--mono)",fontSize:10,background:"var(--glass2)",
            borderRadius:3,padding:"1px 5px",color:"var(--cyan)" }}>{p.slice(1,-1)}</code>;
        }
        if (p.startsWith("**")) {
          return <strong key={i} style={{ color:"var(--white)",fontWeight:700 }}>{p.slice(2,-2)}</strong>;
        }
        // Highlight citations
        const html = p.replace(/\(pg_\d+[^)]*\)/g, m =>
          `<span style="color:var(--cyan);font-family:var(--mono);font-size:10px;font-weight:500">${m}</span>`
        );
        return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </span>
  );
}

function Message({ msg, isStreaming, onViewPages }) {
  const isUser = msg.role === "user";
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(msg.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div style={{ display:"flex",flexDirection:"column",
      alignItems:isUser?"flex-end":"flex-start",marginBottom:22,
      animation:"fadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both" }}>
      <div style={{ maxWidth:"82%",minWidth:60 }}>
        <div style={{ fontSize:8,fontFamily:"var(--mono)",color:"var(--text2)",
          marginBottom:5,letterSpacing:"0.1em",textAlign:isUser?"right":"left" }}>
          {isUser?"YOU":"MISTRAL · RAG"}
        </div>

        {!isUser && msg.meta && <RetrievalTrace meta={msg.meta} onViewPages={onViewPages} />}

        <div style={{ position:"relative" }}>
          <div style={{
            padding:"12px 16px",
            borderRadius:isUser?"12px 4px 12px 12px":"4px 12px 12px 12px",
            background:isUser?"rgba(230,57,70,0.08)":"var(--glass)",
            border:`1px solid ${isUser?"rgba(230,57,70,0.2)":"var(--border)"}`,
            fontSize:13,color:"var(--white2)",lineHeight:1.85,
            whiteSpace:"pre-wrap",wordBreak:"break-word",
          }}>
            {isUser ? msg.content : <MarkdownLite text={msg.content||""} />}
            {isStreaming && <span className="blink-cur" />}
          </div>

          {!isStreaming && msg.content && (
            <button onClick={copy} style={{
              position:"absolute",bottom:8,right:8,
              padding:"2px 7px",borderRadius:"var(--r-sm)",fontSize:8,
              fontFamily:"var(--mono)",background:"var(--glass2)",
              border:"1px solid var(--border)",color:copied?"var(--green)":"var(--text2)",
              opacity:0,transition:"all 0.15s",cursor:"pointer",
            }}
            onMouseOver={e=>e.currentTarget.style.opacity="1"}
            onMouseOut={e=>e.currentTarget.style.opacity="0"}
            >{copied?"✓ copied":"copy"}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Upload item with streaming progress
// ─────────────────────────────────────────────────────────────────
function UploadItem({ item, onRemove, onDelete }) {
  const fm = fmeta_(item.file?.name || item.filename || "x.txt");
  const sc = { pending:"var(--text2)", indexing:"var(--gold)", done:"var(--green)", error:"var(--rose)" }[item.status]||"var(--text2)";
  const isDoc = !item.file; // indexed doc from corpus, not a queue item

  return (
    <div className="fade-up" style={{
      display:"flex",alignItems:"flex-start",gap:10,padding:"10px 12px",
      borderRadius:"var(--r)",
      border:`1px solid ${item.status==="done"?"rgba(16,185,129,0.2)":item.status==="error"?"rgba(251,113,133,0.2)":item.status==="indexing"?"rgba(245,158,11,0.2)":"var(--border)"}`,
      background:"var(--glass)",transition:"all 0.2s",
    }}>
      <div style={{ width:34,height:34,borderRadius:"var(--r-sm)",flexShrink:0,
        background:fm.color+"12",border:`1px solid ${fm.color}25`,
        display:"flex",alignItems:"center",justifyContent:"center",
        fontSize:7,fontWeight:700,color:fm.color,fontFamily:"var(--mono)" }}>
        {fm.badge}
      </div>

      <div style={{ flex:1,minWidth:0 }}>
        <div style={{ fontSize:11,color:"var(--white2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontWeight:500 }}>
          {item.file?.name || item.filename}
        </div>
        <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:1 }}>
          {item.file ? `${(item.file.size/1024).toFixed(1)} KB` : `${item.total_pages}p · ${num_(item.total_words)}w`}
        </div>

        {item.status==="indexing" && (
          <div style={{ marginTop:5 }}>
            <div style={{ height:2,background:"var(--border)",borderRadius:99,overflow:"hidden" }}>
              <div style={{ height:"100%",borderRadius:99,
                background:"linear-gradient(90deg,var(--gold),var(--crimson))",
                width:`${item.progress||0}%`,transition:"width 0.4s" }} />
            </div>
            <div className="pulse-txt" style={{ fontSize:8,color:"var(--gold)",fontFamily:"var(--mono)",marginTop:2 }}>
              {item.progressMsg || "indexing…"} {item.progress ? `(${item.progress}%)` : ""}
            </div>
          </div>
        )}

        {item.status==="done" && item.result && (
          <div style={{ display:"flex",flexWrap:"wrap",gap:3,marginTop:4 }}>
            <Chip text={`${item.result.total_pages}p`} color="var(--green)" size={8} />
            <Chip text={`${num_(item.result.total_words)}w`} color="var(--text2)" size={8} />
          </div>
        )}
        {item.status==="error" && (
          <div style={{ fontSize:9,color:"var(--rose)",marginTop:2,lineHeight:1.4 }}>{item.error||"Failed"}</div>
        )}
      </div>

      <div style={{ display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4,flexShrink:0 }}>
        <span style={{ fontSize:8,fontFamily:"var(--mono)",color:sc,fontWeight:700 }}>
          {item.status==="indexing"?<span className="spin">↻</span>:item.status.toUpperCase()}
        </span>
        {item.status!=="indexing" && (
          <button onClick={()=>onRemove?.(item.file?.name)} style={{ background:"none",border:"none",color:"var(--text2)",cursor:"pointer",fontSize:14,lineHeight:1 }}>×</button>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Indexed doc card with delete
// ─────────────────────────────────────────────────────────────────
function DocCard({ doc, selected, onClick, onDelete, onExplore }) {
  const fm     = fmeta_(doc.filename||doc.doc_id+".txt");
  const topics = (doc.all_topics||doc.topics||[]);
  const [confirming, setConfirming] = useState(false);

  return (
    <div style={{
      padding:"9px 10px",borderRadius:"var(--r)",cursor:"pointer",marginBottom:4,
      border:`1px solid ${selected?"rgba(230,57,70,0.35)":"var(--border)"}`,
      background:selected?"rgba(230,57,70,0.05)":"var(--glass)",transition:"all 0.15s",
    }} onClick={onClick}>
      <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:3 }}>
        <span style={{ fontSize:7,fontWeight:700,color:fm.color,fontFamily:"var(--mono)",
          background:fm.color+"12",border:`1px solid ${fm.color}25`,borderRadius:3,padding:"1px 5px" }}>{fm.badge}</span>
        <span style={{ fontSize:11,fontWeight:600,color:"var(--white2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1 }}>
          {doc.doc_id}
        </span>
        <button onClick={e=>{e.stopPropagation();onExplore();}} style={{ background:"none",border:"none",color:"var(--text2)",cursor:"pointer",fontSize:9,fontFamily:"var(--mono)",padding:"1px 4px",flexShrink:0 }}>↗</button>
        {confirming
          ? <button onClick={e=>{e.stopPropagation();onDelete(doc.doc_id);setConfirming(false);}} style={{ background:"rgba(251,113,133,0.15)",border:"1px solid rgba(251,113,133,0.4)",borderRadius:3,color:"var(--rose)",cursor:"pointer",fontSize:8,fontFamily:"var(--mono)",padding:"1px 6px",flexShrink:0 }}>confirm</button>
          : <button onClick={e=>{e.stopPropagation();setConfirming(true);setTimeout(()=>setConfirming(false),3000);}} style={{ background:"none",border:"none",color:"var(--text3)",cursor:"pointer",fontSize:10,padding:"1px 3px",flexShrink:0 }}>🗑</button>
        }
      </div>
      <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)" }}>
        {doc.total_pages}p · {num_(doc.total_words)}w
      </div>
      {topics.length>0 && (
        <div style={{ display:"flex",flexWrap:"wrap",gap:3,marginTop:5 }}>
          {topics.slice(0,3).map(t=>(
            <span key={t} style={{ fontSize:7,color:"var(--text2)",background:"var(--glass2)",
              border:"1px solid var(--border)",borderRadius:3,padding:"1px 5px",fontFamily:"var(--mono)" }}>{t}</span>
          ))}
          {topics.length>3&&<span style={{ fontSize:7,color:"var(--text3)",fontFamily:"var(--mono)" }}>+{topics.length-3}</span>}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  MAIN APP
// ─────────────────────────────────────────────────────────────────
const TABS = ["chat","analytics","search"];

export default function App() {
  // Corpus
  const [docs, setDocs]           = useState([]);
  const [allPages, setAllPages]   = useState([]);
  const [corpStats, setCorpStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);

  // Upload queue
  const [queue, setQueue]         = useState([]);
  const [dragOver, setDragOver]   = useState(false);
  const [dragCount, setDragCount] = useState(0);
  const fileRef = useRef(null);

  // Chat
  const [messages, setMessages]   = useState(() => {
    try { return JSON.parse(localStorage.getItem("rag_chat")||"[]"); } catch { return []; }
  });
  const [input, setInput]         = useState("");
  const [streaming, setStreaming] = useState(false);
  const [pipeStep, setPipeStep]   = useState(null);
  const [docFilter, setDocFilter] = useState(null);
  const chatEndRef   = useRef(null);
  const textareaRef  = useRef(null);

  // Search panel
  const [searchQ, setSearchQ]         = useState("");
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching]     = useState(false);

  // UI
  const [tab, setTab]                   = useState("chat");
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [explorerHL, setExplorerHL]     = useState([]);
  const [backendOk, setBackendOk]       = useState(null);
  const [showHelp, setShowHelp]         = useState(false);

  // ── Persist chat ─────────────────────────────────────────────
  useEffect(() => {
    try { localStorage.setItem("rag_chat", JSON.stringify(messages.slice(-60))); } catch {}
  }, [messages]);

  // ── Boot ─────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`${API}/health`, { signal:AbortSignal.timeout(4000) });
        setBackendOk(r.ok);
        if (r.ok) { refreshCorpus(); toast.success("Backend connected"); }
        else toast.error("Backend returned error");
      } catch { setBackendOk(false); toast.error("Cannot reach backend on :8000"); }
    })();
  }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior:"smooth" }); }, [messages]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight,180)+"px";
  }, [input]);

  // Global shortcuts
  useEffect(() => {
    const fn = e => {
      if ((e.metaKey||e.ctrlKey)&&e.key==="k") { e.preventDefault(); textareaRef.current?.focus(); }
      if ((e.metaKey||e.ctrlKey)&&e.key==="?") { e.preventDefault(); setShowHelp(h=>!h); }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);

  // ── Corpus loading ────────────────────────────────────────────
  const refreshCorpus = async () => {
    try {
      const r = await fetch(`${API}/corpus`);
      const d = await r.json();
      setCorpStats(d); setDocs(d.documents||[]);
    } catch {}
  };

  const loadAnalytics = async () => {
    try {
      const r = await fetch(`${API}/analytics`);
      const d = await r.json();
      setAnalytics(d);
    } catch {}
  };

  const loadAllPages = async () => {
    try {
      const r = await fetch(`${API}/corpus`); const d = await r.json();
      const all = [];
      for (const doc of d.documents||[]) {
        const r2 = await fetch(`${API}/documents/${doc.doc_id}`); const d2 = await r2.json();
        all.push(...(d2.pages||[]));
      }
      setAllPages(all); setCorpStats(d); setDocs(d.documents||[]);
    } catch {}
  };

  // ── Tab switching with lazy load ──────────────────────────────
  useEffect(() => {
    if (tab==="analytics") loadAnalytics();
  }, [tab]);

  // ── File upload ───────────────────────────────────────────────
  const addFiles = useCallback(files => {
    const valid   = Array.from(files).filter(f=>ACCEPTED.includes(ext_(f.name)));
    const invalid = Array.from(files).filter(f=>!ACCEPTED.includes(ext_(f.name)));
    if (invalid.length) toast.error(`Unsupported: ${invalid.map(f=>f.name).join(", ")}`);
    if (!valid.length) return;
    setQueue(q => {
      const ex = new Set(q.map(x=>x.file.name));
      const ns = valid.filter(f=>!ex.has(f.name)).map(f=>({file:f,status:"pending",result:null,error:null,progress:0,progressMsg:""}));
      if (ns.length) toast.info(`${ns.length} file(s) queued`);
      return [...q,...ns];
    });
  }, []);

  const removeFromQueue = name => setQueue(q=>q.filter(x=>x.file.name!==name||x.status==="indexing"));

  // ── Streaming ingest ──────────────────────────────────────────
  const ingestAll = async () => {
    const pending = queue.filter(x=>x.status==="pending");
    for (const item of pending) {
      setQueue(q=>q.map(x=>x.file.name===item.file.name?{...x,status:"indexing",progress:0,progressMsg:"starting…"}:x));

      const form = new FormData();
      form.append("file", item.file);

      try {
        const r = await fetch(`${API}/ingest/stream`, { method:"POST", body:form });
        if (!r.ok) { const e=await r.json(); throw new Error(e.detail||"Ingest failed"); }

        const reader  = r.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let totalChunks = 1;
        let result = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream:true });
          const lines = buf.split("\n"); buf = lines.pop();
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const raw = line.slice(6).trim();
            if (raw==="[DONE]") break;
            try {
              const ev = JSON.parse(raw);
              if (ev.event==="start") {
                totalChunks = ev.total_chunks||1;
                setQueue(q=>q.map(x=>x.file.name===item.file.name?{...x,progressMsg:`0 / ${totalChunks} pages`}:x));
              }
              if (ev.event==="progress") {
                const pct = Math.round((ev.chunk/ev.of)*100);
                setQueue(q=>q.map(x=>x.file.name===item.file.name?{...x,progress:pct,progressMsg:`${ev.chunk} / ${ev.of} pages`}:x));
              }
              if (ev.event==="done") {
                result = ev;
              }
              if (ev.event==="error") throw new Error(ev.message);
            } catch {}
          }
        }

        setQueue(q=>q.map(x=>x.file.name===item.file.name?{...x,status:"done",progress:100,result}:x));
        toast.success(`Indexed "${item.file.name}" (${result?.total_pages||"?"} pages)`);
        await refreshCorpus();
      } catch (e) {
        setQueue(q=>q.map(x=>x.file.name===item.file.name?{...x,status:"error",error:e.message}:x));
        toast.error(`Failed: ${item.file.name}`);
      }
    }
    await refreshCorpus();
  };

  // ── Delete document ───────────────────────────────────────────
  const deleteDoc = async (doc_id) => {
    try {
      const r = await fetch(`${API}/documents/${doc_id}`, { method:"DELETE" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail||"Delete failed");
      toast.success(`Removed "${doc_id}"`);
      await refreshCorpus();
      if (docFilter?.includes(doc_id)) setDocFilter(null);
    } catch (e) { toast.error(e.message); }
  };

  // ── Send chat ─────────────────────────────────────────────────
  const sendMessage = async () => {
    const q = input.trim();
    if (!q||streaming||!hasCorpus) return;
    setInput("");
    setStreaming(true);

    const history = messages.filter(m=>m.role==="user"||(m.role==="assistant"&&m.content))
      .map(m=>({ role:m.role, content:m.content }));

    const uid=Date.now(), aid=uid+1;
    setMessages(prev=>[...prev,{role:"user",content:q,id:uid},{role:"assistant",content:"",id:aid,meta:null}]);
    setPipeStep("retrieve");

    try {
      const r = await fetch(`${API}/query/stream`,{
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({query:q,doc_filter:docFilter,history}),
      });
      if (!r.ok) { const e=await r.json(); throw new Error(e.detail||"Query failed"); }

      const reader=r.body.getReader(); const decoder=new TextDecoder(); let buf="";
      setPipeStep("fetch");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value,{stream:true});
        const lines=buf.split("\n"); buf=lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data=line.slice(6).trim();
          if (data==="[DONE]") break;
          if (data.startsWith("__META__")) {
            setMessages(prev=>prev.map(m=>m.id===aid?{...m,meta:JSON.parse(data.slice(8))}:m));
            setPipeStep("generate"); continue;
          }
          try { setMessages(prev=>prev.map(m=>m.id===aid?{...m,content:m.content+JSON.parse(data)}:m)); }
          catch {}
        }
      }
    } catch (e) {
      setMessages(prev=>prev.map(m=>m.id===aid?{...m,content:`❌ ${e.message}`}:m));
      toast.error(e.message);
    } finally { setStreaming(false); setPipeStep(null); }
  };

  // ── Corpus search ─────────────────────────────────────────────
  const runSearch = async () => {
    if (!searchQ.trim()) return;
    setSearching(true);
    try {
      const r = await fetch(`${API}/search?q=${encodeURIComponent(searchQ)}&limit=30`);
      const d = await r.json();
      setSearchResults(d);
    } catch (e) { toast.error(e.message); }
    finally { setSearching(false); }
  };

  // ── Export chat ───────────────────────────────────────────────
  const exportChat = () => {
    const lines = messages.map(m=>`## ${m.role==="user"?"You":"Assistant"}\n\n${m.content}`);
    const md = `# RAG Chat Export\n\n${new Date().toISOString()}\n\n---\n\n${lines.join("\n\n---\n\n")}`;
    const blob = new Blob([md], { type:"text/markdown" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href=url; a.download=`chat-${Date.now()}.md`; a.click();
    URL.revokeObjectURL(url);
    toast.success("Chat exported as Markdown");
  };

  // ── Explorer ──────────────────────────────────────────────────
  const openExplorer = async (hlIds=[]) => {
    setExplorerHL(hlIds);
    await loadAllPages();
    setExplorerOpen(true);
  };

  // ── Derived ───────────────────────────────────────────────────
  const hasPending = queue.some(x=>x.status==="pending");
  const hasCorpus  = corpStats && corpStats.total_pages > 0;
  const canSend    = hasCorpus && !streaming && input.trim();

  // ─────────────────────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────────────────────
  return (
    <>
      <style>{CSS}</style>
      <Toasts />
      <Explorer open={explorerOpen} onClose={()=>setExplorerOpen(false)}
        docs={docs} allPages={allPages} highlightIds={explorerHL} />

      {/* Help modal */}
      {showHelp && (
        <div style={{ position:"fixed",inset:0,zIndex:800,background:"rgba(7,8,10,0.9)",
          display:"flex",alignItems:"center",justifyContent:"center",backdropFilter:"blur(8px)" }}
          onClick={()=>setShowHelp(false)}>
          <div onClick={e=>e.stopPropagation()} className="scale-in" style={{
            background:"var(--surface2)",border:"1px solid var(--border2)",borderRadius:"var(--r-lg)",
            padding:"28px 32px",maxWidth:400,width:"90vw",
          }}>
            <div style={{ fontWeight:800,fontSize:16,color:"var(--white)",marginBottom:16,fontFamily:"var(--body)" }}>Keyboard Shortcuts</div>
            {[
              ["⌘K","Focus chat input"],
              ["↵","Send message"],
              ["⇧↵","New line in input"],
              ["⌘?","Toggle this help"],
              ["ESC","Close drawer / modal"],
            ].map(([k,d])=>(
              <div key={k} style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10 }}>
                <span style={{ fontSize:11,color:"var(--text)" }}>{d}</span>
                <kbd style={{ fontFamily:"var(--mono)",fontSize:10,background:"var(--glass2)",
                  border:"1px solid var(--border2)",borderRadius:"var(--r-sm)",
                  padding:"3px 10px",color:"var(--white2)" }}>{k}</kbd>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display:"flex",height:"100vh",overflow:"hidden",background:"var(--bg)",position:"relative",zIndex:1 }}>

        {/* ══ LEFT SIDEBAR ══ */}
        <aside style={{ width:220,flexShrink:0,borderRight:"1px solid var(--border)",
          background:"var(--surface)",display:"flex",flexDirection:"column",overflow:"hidden" }}>
          {/* Brand */}
          <div style={{ padding:"16px 14px 12px",borderBottom:"1px solid var(--border)",flexShrink:0 }}>
            <div style={{ fontFamily:"var(--body)",fontSize:19,fontWeight:900,letterSpacing:"-0.04em",lineHeight:1,marginBottom:2 }}>
              <span style={{ color:"var(--crimson)" }}>PAGE</span><span style={{ color:"var(--white)" }}>INDEX</span>
            </div>
            <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em",marginBottom:8 }}>
              VECTORLESS RAG · MISTRAL AI
            </div>
            <div style={{ display:"flex",alignItems:"center",gap:5 }}>
              <Dot color={backendOk===null?"var(--text3)":backendOk?"var(--green)":"var(--rose)"} glow={backendOk===true} />
              <span style={{ fontSize:8,fontFamily:"var(--mono)",
                color:backendOk===null?"var(--text3)":backendOk?"var(--green)":"var(--rose)" }}>
                {backendOk===null?"connecting…":backendOk?"v5 ready":"offline"}
              </span>
            </div>
          </div>

          {/* Corpus stats */}
          {hasCorpus && (
            <div style={{ padding:"10px 14px",borderBottom:"1px solid var(--border)",flexShrink:0 }}>
              <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:5 }}>
                {[
                  { v:corpStats.total_documents, l:"DOCS",  c:"var(--crimson)" },
                  { v:corpStats.total_pages,     l:"PAGES", c:"var(--cyan)"    },
                ].map(c=>(
                  <div key={c.l} style={{ padding:"8px 10px",background:"var(--glass)",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",textAlign:"center" }}>
                    <div style={{ fontSize:18,fontWeight:800,color:c.c,lineHeight:1,fontFamily:"var(--body)",letterSpacing:"-0.02em" }}>{c.v}</div>
                    <div style={{ fontSize:7,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:2,letterSpacing:"0.1em" }}>{c.l}</div>
                  </div>
                ))}
              </div>
              <button onClick={()=>openExplorer()} style={{ marginTop:6,width:"100%",padding:"5px 0",
                background:"var(--glass)",border:"1px solid var(--border2)",borderRadius:"var(--r-sm)",
                color:"var(--text2)",cursor:"pointer",fontSize:9,fontFamily:"var(--mono)",transition:"all 0.15s" }}
                onMouseOver={e=>{e.currentTarget.style.color="var(--white)";e.currentTarget.style.borderColor="var(--crimson)";}}
                onMouseOut={e=>{e.currentTarget.style.color="var(--text2)";e.currentTarget.style.borderColor="var(--border2)";}}
              >browse all pages ↗</button>
            </div>
          )}

          {/* Docs list */}
          <div style={{ flex:1,overflowY:"auto",padding:"10px 14px" }}>
            <div style={{ fontSize:8,color:"var(--text2)",letterSpacing:"0.1em",marginBottom:8,fontFamily:"var(--mono)" }}>DOCUMENTS</div>
            {docs.length>1 && (
              <div onClick={()=>setDocFilter(null)} style={{
                padding:"7px 10px",borderRadius:"var(--r-sm)",cursor:"pointer",marginBottom:4,
                border:`1px solid ${docFilter===null?"rgba(230,57,70,0.35)":"var(--border)"}`,
                background:docFilter===null?"rgba(230,57,70,0.05)":"transparent",transition:"all 0.15s",
              }}>
                <div style={{ fontSize:10,fontWeight:600,color:docFilter===null?"var(--crimson)":"var(--white2)" }}>All documents</div>
                <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:1 }}>search entire corpus</div>
              </div>
            )}
            {docs.map(d=>(
              <DocCard key={d.doc_id} doc={d}
                selected={docFilter?.includes(d.doc_id)}
                onClick={()=>setDocFilter(docFilter?.includes(d.doc_id)?null:[d.doc_id])}
                onDelete={deleteDoc}
                onExplore={()=>openExplorer([])}
              />
            ))}
            {docs.length===0 && (
              <div style={{ fontSize:10,color:"var(--text2)",lineHeight:1.9 }}>No documents yet.<br/>Upload files →</div>
            )}
          </div>

          {/* Bottom: help */}
          <div style={{ padding:"10px 14px",borderTop:"1px solid var(--border)",flexShrink:0,display:"flex",gap:5 }}>
            <button onClick={()=>setShowHelp(true)} className="btn" style={{ flex:1,justifyContent:"center",fontSize:9 }}>⌘? shortcuts</button>
          </div>
        </aside>

        {/* ══ CENTER PANEL ══ */}
        <main style={{ flex:1,display:"flex",flexDirection:"column",overflow:"hidden",minWidth:0,borderRight:"1px solid var(--border)" }}>
          {/* Tab bar */}
          <div style={{ display:"flex",alignItems:"center",padding:"0 20px",
            borderBottom:"1px solid var(--border)",background:"var(--glass)",backdropFilter:"blur(12px)",flexShrink:0 }}>
            {TABS.map(t=>(
              <button key={t} onClick={()=>setTab(t)} style={{
                padding:"12px 14px",background:"none",border:"none",cursor:"pointer",
                fontSize:11,fontFamily:"var(--mono)",letterSpacing:"0.06em",
                color:tab===t?"var(--white)":"var(--text2)",
                borderBottom:`2px solid ${tab===t?"var(--crimson)":"transparent"}`,
                transition:"all 0.15s",fontWeight:tab===t?700:400,
              }}>{t.toUpperCase()}</button>
            ))}
            <div style={{ flex:1 }} />
            {/* Topbar status */}
            {tab==="chat" && (
              <>
                {docFilter
                  ? <><span style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)" }}>SCOPE</span>
                      {docFilter.map(d=><Chip key={d} text={d} color="var(--crimson)" size={9} />)}
                      <button onClick={()=>setDocFilter(null)} className="btn" style={{ fontSize:9,padding:"3px 8px" }}>× all</button>
                    </>
                  : <span style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)" }}>
                      {hasCorpus?`${corpStats.total_documents} doc(s) · ${corpStats.total_pages} pages`:"Upload docs to begin"}
                    </span>
                }
                {messages.length>0&&<>
                  <button onClick={exportChat} className="btn" style={{ fontSize:9,padding:"3px 8px",marginLeft:6 }}>↓ export</button>
                  <button onClick={()=>setMessages([])} className="btn" style={{ fontSize:9,padding:"3px 8px" }}>clear</button>
                </>}
              </>
            )}
          </div>

          {/* ── CHAT TAB ── */}
          {tab==="chat" && (
            <>
              <div style={{ flex:1,overflowY:"auto",padding:"28px max(20px,6%)" }}>
                {!messages.length && (
                  <div style={{ textAlign:"center",padding:"80px 0 40px",animation:"fadeIn 0.6s ease" }}>
                    <div style={{ fontSize:56,opacity:0.05,fontWeight:900,color:"var(--crimson)",fontFamily:"var(--body)",letterSpacing:"-0.05em",lineHeight:1 }}>◎</div>
                    {hasCorpus ? (
                      <>
                        <div style={{ fontSize:22,color:"var(--white)",fontWeight:800,marginBottom:6,marginTop:12 }}>Ask anything</div>
                        <div style={{ fontSize:12,color:"var(--text)",lineHeight:2 }}>
                          {corpStats.total_documents} doc{corpStats.total_documents!==1?"s":""} · {corpStats.total_pages} indexed pages<br/>
                          <span style={{ fontSize:10,color:"var(--text2)" }}>No vectors — Mistral reads the PageIndex and picks the best chunks</span>
                        </div>
                        {corpStats.all_topics?.length>0&&(
                          <div style={{ display:"flex",flexWrap:"wrap",justifyContent:"center",gap:6,marginTop:20 }}>
                            {corpStats.all_topics.slice(0,8).map(t=>(
                              <button key={t} onClick={()=>setInput(`Tell me about ${t}`)} style={{
                                padding:"5px 14px",borderRadius:"var(--r-sm)",cursor:"pointer",
                                fontSize:11,background:"var(--glass)",fontFamily:"var(--body)",
                                border:"1px solid var(--border2)",color:"var(--text)",transition:"all 0.15s",
                              }}
                              onMouseOver={e=>{e.currentTarget.style.borderColor="rgba(230,57,70,0.35)";e.currentTarget.style.color="var(--white)";}}
                              onMouseOut={e=>{e.currentTarget.style.borderColor="var(--border2)";e.currentTarget.style.color="var(--text)";}}
                              >{t}</button>
                            ))}
                          </div>
                        )}
                        <div style={{ marginTop:16,fontSize:9,color:"var(--text3)",fontFamily:"var(--mono)" }}>
                          ↵ send · ⇧↵ newline · ⌘K focus · ⌘? help
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize:13,color:"var(--text2)",marginTop:12 }}>Upload documents in the right panel to start</div>
                    )}
                  </div>
                )}
                {messages.map((m,i)=>(
                  <Message key={m.id||i} msg={m}
                    isStreaming={streaming&&m.role==="assistant"&&i===messages.length-1}
                    onViewPages={ids=>openExplorer(ids)} />
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* Input area */}
              <div style={{ padding:"12px max(20px,6%)",borderTop:"1px solid var(--border)",background:"var(--glass)",backdropFilter:"blur(12px)",flexShrink:0 }}>
                {pipeStep && <PipelineMini active={pipeStep} />}
                <div style={{
                  display:"flex",gap:10,alignItems:"flex-end",
                  background:"var(--surface2)",border:`1px solid ${canSend?"var(--border2)":"var(--border)"}`,
                  borderRadius:"var(--r-xl)",padding:"10px 14px",transition:"all 0.25s",
                  boxShadow:canSend?"0 0 0 1px rgba(230,57,70,0.08),0 0 24px rgba(230,57,70,0.04)":"none",
                }}>
                  <textarea ref={textareaRef} value={input}
                    onChange={e=>setInput(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}}}
                    placeholder={hasCorpus?"Ask anything… (⌘K to focus)":"Upload documents first →"}
                    disabled={!hasCorpus||streaming}
                    rows={1}
                    style={{ flex:1,background:"none",border:"none",color:"var(--white)",
                      fontSize:13,outline:"none",lineHeight:1.7,minHeight:22,maxHeight:180,
                      overflowY:"auto",fontFamily:"var(--body)" }} />
                  <button onClick={sendMessage} disabled={!canSend} className="btn-primary"
                    style={{ width:36,height:36,padding:0,borderRadius:"var(--r)",flexShrink:0,
                      fontSize:16,fontWeight:900,justifyContent:"center",
                      boxShadow:canSend?"0 2px 16px var(--crim-glow)":"none" }}>
                    {streaming?<span className="spin" style={{ fontSize:12 }}>↻</span>:"↑"}
                  </button>
                </div>
                <div style={{ fontSize:8,color:"var(--text3)",marginTop:5,textAlign:"center",fontFamily:"var(--mono)" }}>
                  mistral reads PageIndex → selects IDs → fetches raw text → streams answer · no embeddings
                </div>
              </div>
            </>
          )}

          {/* ── ANALYTICS TAB ── */}
          {tab==="analytics" && (
            <div style={{ flex:1,overflow:"hidden",display:"flex",flexDirection:"column" }}>
              <div style={{ padding:"12px 20px",borderBottom:"1px solid var(--border)",flexShrink:0,display:"flex",alignItems:"center",gap:8 }}>
                <span style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",letterSpacing:"0.1em" }}>CORPUS ANALYTICS</span>
                <div style={{ flex:1 }} />
                <button onClick={loadAnalytics} className="btn" style={{ fontSize:9 }}>↺ refresh</button>
              </div>
              <div style={{ flex:1,overflowY:"auto" }}>
                <Analytics data={analytics} />
              </div>
            </div>
          )}

          {/* ── SEARCH TAB ── */}
          {tab==="search" && (
            <div style={{ flex:1,display:"flex",flexDirection:"column",overflow:"hidden" }}>
              <div style={{ padding:"14px 20px",borderBottom:"1px solid var(--border)",flexShrink:0 }}>
                <div style={{ display:"flex",gap:8,alignItems:"center" }}>
                  <input value={searchQ} onChange={e=>setSearchQ(e.target.value)}
                    onKeyDown={e=>e.key==="Enter"&&runSearch()}
                    placeholder="Search corpus — keyword or phrase…"
                    style={{ flex:1,background:"var(--surface2)",border:"1px solid var(--border2)",
                      borderRadius:"var(--r)",color:"var(--white)",fontSize:13,
                      padding:"9px 14px",outline:"none",fontFamily:"var(--body)" }} />
                  <button onClick={runSearch} disabled={!searchQ.trim()||searching} className="btn-primary" style={{ padding:"9px 18px",borderRadius:"var(--r)" }}>
                    {searching?<span className="spin">↻</span>:"Search"}
                  </button>
                </div>
                {searchResults && (
                  <div style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:6 }}>
                    {searchResults.count} results for "{searchResults.query}"
                  </div>
                )}
              </div>
              <div style={{ flex:1,overflowY:"auto",padding:"14px 20px",display:"flex",flexDirection:"column",gap:8 }}>
                {!searchResults && !searching && (
                  <div style={{ textAlign:"center",padding:"60px 0",color:"var(--text2)" }}>
                    <div style={{ fontSize:28,opacity:0.1,marginBottom:10 }}>⌕</div>
                    <div style={{ fontSize:12 }}>Enter a keyword or phrase to search all indexed pages</div>
                  </div>
                )}
                {searchResults?.results?.map(r=>(
                  <div key={r.page_id} style={{ padding:"12px 14px",border:"1px solid var(--border)",borderRadius:"var(--r)",background:"var(--glass)" }} className="fade-up">
                    <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:6,flexWrap:"wrap" }}>
                      <Chip text={r.page_id} color="var(--crimson)" size={8} />
                      <span style={{ fontSize:9,color:"var(--text2)",fontFamily:"var(--mono)" }}>{r.filename}</span>
                      <Chip text={r.doc_page} color="var(--text2)" size={8} />
                      <span style={{ fontSize:8,color:"var(--gold)",fontFamily:"var(--mono)",marginLeft:"auto" }}>score: {r.score}</span>
                    </div>
                    {r.summary&&<div style={{ fontSize:11,color:"var(--text)",lineHeight:1.7,marginBottom:6,fontStyle:"italic" }}>{r.summary}</div>}
                    <div style={{ fontSize:10,color:"var(--text2)",lineHeight:1.7,fontFamily:"var(--mono)",
                      background:"var(--bg1)",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",
                      padding:"7px 9px",whiteSpace:"pre-wrap",maxHeight:120,overflowY:"auto" }}>
                      {r.snippet}
                    </div>
                    <div style={{ display:"flex",gap:4,marginTop:6,flexWrap:"wrap" }}>
                      {(r.main_topics||[]).map(t=><Chip key={t} text={t} color="var(--sky)" size={8} />)}
                      <button onClick={()=>setInput(`Tell me about ${r.page_id}`)} style={{
                        fontSize:8,fontFamily:"var(--mono)",background:"none",border:"1px solid var(--border2)",
                        borderRadius:3,color:"var(--text2)",cursor:"pointer",padding:"1px 7px",marginLeft:"auto",
                      }}>ask about this ↗</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* ══ RIGHT: UPLOAD PANEL ══ */}
        <aside style={{ width:290,flexShrink:0,background:"var(--surface)",display:"flex",flexDirection:"column",overflow:"hidden",borderLeft:"1px solid var(--border)" }}>
          <div style={{ padding:"14px 14px 10px",borderBottom:"1px solid var(--border)",flexShrink:0 }}>
            <div style={{ fontSize:8,color:"var(--text2)",letterSpacing:"0.1em",marginBottom:10,fontFamily:"var(--mono)" }}>UPLOAD & INDEX</div>

            {/* Drop zone */}
            <div
              onDragEnter={e=>{e.preventDefault();setDragCount(c=>c+1);setDragOver(true);}}
              onDragOver={e=>e.preventDefault()}
              onDragLeave={e=>{e.preventDefault();setDragCount(c=>{const n=c-1;if(n<=0)setDragOver(false);return Math.max(0,n);});}}
              onDrop={e=>{e.preventDefault();setDragOver(false);setDragCount(0);addFiles(e.dataTransfer.files);}}
              onClick={()=>fileRef.current?.click()}
              style={{
                border:`1px dashed ${dragOver?"var(--crimson)":"var(--border2)"}`,
                borderRadius:"var(--r)",padding:"18px 12px",textAlign:"center",cursor:"pointer",
                background:dragOver?"var(--crim-dim)":"var(--glass)",transition:"all 0.2s",marginBottom:10,
                boxShadow:dragOver?"0 0 20px var(--crim-glow)":"none",
                transform:dragOver?"scale(1.01)":"none",
              }}
            >
              <div style={{ fontSize:18,marginBottom:5,opacity:dragOver?0.8:0.2,transition:"all 0.2s" }}>⬆</div>
              <div style={{ fontSize:10,color:dragOver?"var(--crimson)":"var(--text2)",lineHeight:1.7,transition:"color 0.2s" }}>
                {dragOver?"Drop to upload":"Drop files or click to browse"}
              </div>
              <div style={{ display:"flex",justifyContent:"center",flexWrap:"wrap",gap:4,marginTop:7 }}>
                {Object.entries(FILE_META).map(([e,m])=>(
                  <span key={e} style={{ fontSize:7,color:m.color,background:m.color+"10",
                    border:`1px solid ${m.color}22`,borderRadius:3,padding:"1px 5px",fontFamily:"var(--mono)" }}>{e}</span>
                ))}
              </div>
              <input ref={fileRef} type="file" accept={ACCEPT_STR} multiple style={{ display:"none" }}
                onChange={e=>addFiles(e.target.files)} />
            </div>

            {queue.length>0 && (
              <div style={{ display:"flex",flexDirection:"column",gap:6,marginBottom:8 }}>
                {queue.map(item=><UploadItem key={item.file.name} item={item} onRemove={removeFromQueue} />)}
              </div>
            )}

            {hasPending && (
              <button onClick={ingestAll} className="btn-primary" style={{ width:"100%",padding:"10px",justifyContent:"center",fontSize:11,letterSpacing:"0.06em",borderRadius:"var(--r)" }}>
                ▶ BUILD INDEX ({queue.filter(x=>x.status==="pending").length} file{queue.filter(x=>x.status==="pending").length!==1?"s":""})
              </button>
            )}
          </div>

          {/* Indexed corpus view */}
          <div style={{ flex:1,overflowY:"auto",padding:"10px 14px" }}>
            {docs.length>0 ? (
              <>
                <Divider label="INDEXED CORPUS" />
                {docs.map(d=>{
                  const fm=fmeta_(d.filename||d.doc_id+".txt");
                  const topics=(d.all_topics||d.topics||[]);
                  return (
                    <div key={d.doc_id} style={{ marginBottom:10,border:"1px solid var(--border)",borderRadius:"var(--r)",padding:"11px 12px",background:"var(--glass)" }}>
                      <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:6 }}>
                        <div style={{ width:28,height:28,borderRadius:"var(--r-sm)",flexShrink:0,
                          background:fm.color+"10",border:`1px solid ${fm.color}22`,
                          display:"flex",alignItems:"center",justifyContent:"center",
                          fontSize:7,fontWeight:900,color:fm.color,fontFamily:"var(--mono)" }}>{fm.badge}</div>
                        <div style={{ flex:1,minWidth:0 }}>
                          <div style={{ fontSize:11,fontWeight:600,color:"var(--white2)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{d.doc_id}</div>
                          <div style={{ fontSize:8,color:"var(--text2)",fontFamily:"var(--mono)",marginTop:1 }}>{d.total_pages}p · {num_(d.total_words)}w</div>
                        </div>
                        <button onClick={()=>openExplorer([])} className="btn" style={{ fontSize:8,padding:"2px 7px",flexShrink:0 }}>↗</button>
                      </div>
                      {topics.length>0 && (
                        <div style={{ display:"flex",flexWrap:"wrap",gap:3 }}>
                          {topics.slice(0,5).map(t=>(
                            <span key={t} style={{ fontSize:8,color:"var(--text2)",background:"var(--glass2)",
                              border:"1px solid var(--border)",borderRadius:3,padding:"1px 5px",fontFamily:"var(--mono)" }}>{t}</span>
                          ))}
                          {topics.length>5&&<span style={{ fontSize:8,color:"var(--text3)",fontFamily:"var(--mono)" }}>+{topics.length-5}</span>}
                        </div>
                      )}
                      {d.ingested_at&&<div style={{ fontSize:7,color:"var(--text3)",fontFamily:"var(--mono)",marginTop:5 }}>{d.ingested_at.replace("T"," ").replace("Z","")} UTC</div>}
                    </div>
                  );
                })}

                {corpStats?.all_topics?.length>0&&(
                  <>
                    <Divider label="CORPUS TOPICS" />
                    <div style={{ display:"flex",flexWrap:"wrap",gap:4 }}>
                      {corpStats.all_topics.map(t=>(
                        <button key={t} onClick={()=>{setInput(`What do the documents say about ${t}?`);setTab("chat");}} style={{
                          padding:"2px 9px",borderRadius:"var(--r-sm)",cursor:"pointer",fontSize:9,
                          background:"var(--glass)",fontFamily:"var(--mono)",border:"1px solid var(--border2)",
                          color:"var(--text2)",transition:"all 0.15s",
                        }}
                        onMouseOver={e=>{e.currentTarget.style.borderColor="rgba(230,57,70,0.3)";e.currentTarget.style.color="var(--crimson)";}}
                        onMouseOut={e=>{e.currentTarget.style.borderColor="var(--border2)";e.currentTarget.style.color="var(--text2)";}}
                        >{t}</button>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <div style={{ textAlign:"center",padding:"50px 12px",color:"var(--text2)" }}>
                <div style={{ fontSize:28,opacity:0.08,fontWeight:800,fontFamily:"var(--body)",marginBottom:10 }}>⬚</div>
                <div style={{ fontSize:11,lineHeight:1.9 }}>Upload files above to see<br/>the PageIndex here</div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}