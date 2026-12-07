import { useState } from "react";
import { api, vnd } from "../api.js";
import { COURSES, COURSE, STATIONS, STATION, ALLERGENS } from "../lib.js";
import { Modal, Field, Tabs, Table, useAction, useDialog, useLoad } from "../ui.jsx";

const EMPTY = { name: "", description: "", price: "", category_id: "", prep_minutes: 10, available: true, course: "main", station: "hot", allergens: [], is_signature: false, pairing_dish_id: "" };

function OptionsEditor({ options, setOptions }) {
  const set = (i, k, v) => setOptions(options.map((o, j) => (j === i ? { ...o, [k]: v } : o)));
  return (
    <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
      <div className="card-title"><h3>Tuỳ chọn món</h3>
        <button className="btn sm" onClick={() => setOptions([...(options || []), { group_name: options?.at(-1)?.group_name || "Độ chín", name: "", price_delta: 0, required: options?.at(-1)?.required ?? true }])}>+ Lựa chọn</button>
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>Cùng “Nhóm” là một câu hỏi. Nhóm bắt buộc: khách phải chọn đúng 1 (vd Độ chín). Nhóm không bắt buộc: chọn tuỳ ý (vd Thêm topping).</p>
      {!options && <div className="muted small">Đang tải…</div>}
      {options?.length === 0 && <div className="muted small">Món này không có tuỳ chọn.</div>}
      <div className="stack" style={{ gap: 8 }}>
        {options?.map((o, i) => (
          <div key={i} className="card" style={{ padding: 10, boxShadow: "none" }}>
            <div className="grid g3" style={{ gap: 8 }}>
              <Field label="Nhóm"><input className="input" value={o.group_name} onChange={(e) => set(i, "group_name", e.target.value)} placeholder="Độ chín" /></Field>
              <Field label="Lựa chọn"><input className="input" value={o.name} onChange={(e) => set(i, "name", e.target.value)} placeholder="Medium rare" /></Field>
              <Field label="Giá cộng thêm (đ)"><input className="input" type="number" inputMode="numeric" step="1000" value={o.price_delta} onChange={(e) => set(i, "price_delta", e.target.value)} /></Field>
            </div>
            <div className="row">
              <label className="check grow"><input type="checkbox" checked={!!o.required} onChange={(e) => setOptions(options.map((x) => (x.group_name === o.group_name ? { ...x, required: e.target.checked } : x)))} /> Nhóm bắt buộc</label>
              <button className="btn sm danger" onClick={() => setOptions(options.filter((_, j) => j !== i))}>Xoá</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DishModal({ dish, dishes, categories, materials, onClose, onSaved }) {
  const isNew = !dish.id;
  const [f, setF] = useState({ ...EMPTY, ...dish, category_id: dish.category_id ?? "", pairing_dish_id: dish.pairing_dish_id ?? "", allergens: dish.allergens || [] });
  const [file, setFile] = useState(null);
  const [recipe, setRecipe] = useState(null);
  const [options, setOptions] = useState(null);
  const [tab, setTab] = useState("info");
  const [custom, setCustom] = useState("");
  const [run, busy] = useAction();
  const dlg = useDialog();
  useLoad(async () => {
    if (isNew) { setRecipe([]); setOptions([]); return; }
    const d = await api(`/dishes/${dish.id}`);
    setRecipe(d.recipe.map((r) => ({ material_id: r.material_id, qty: r.qty })));
    setOptions(d.options.map((o) => ({ group_name: o.group_name, name: o.name, price_delta: o.price_delta, required: o.required })));
  }, [dish.id]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const toggleAl = (a) => setF({ ...f, allergens: f.allergens.includes(a) ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] });
  const preview = file ? URL.createObjectURL(file) : f.image_url;
  const cost = (recipe || []).reduce((s, r) => s + (Number(r.qty) || 0) * (materials.find((x) => x.id === Number(r.material_id))?.avg_cost || 0), 0);

  const save = () => run(async () => {
    const form = new FormData();
    for (const k of ["name", "description", "price", "category_id", "prep_minutes", "available", "course", "station", "is_signature", "pairing_dish_id"]) form.append(k, f[k] ?? "");
    form.append("allergens", f.allergens.join(","));
    if (file) form.append("image", file);
    const saved = await api(isNew ? "/dishes" : `/dishes/${dish.id}`, { method: isNew ? "POST" : "PUT", form });
    if (recipe) await api(`/dishes/${saved.id}/recipe`, { method: "PUT", body: { lines: recipe.filter((r) => r.material_id && Number(r.qty) > 0) } });
    if (options) await api(`/dishes/${saved.id}/options`, { method: "PUT", body: { options: options.map((o) => ({ ...o, price_delta: Number(o.price_delta) || 0 })) } });
    onSaved();
  }, "Đã lưu món");

  const del = async () => {
    if (!(await dlg.confirm(`Xoá món ${dish.name}? Món đã có trong đơn sẽ chỉ bị ẩn.`, { danger: true, yes: "Xoá" }))) return;
    run(async () => { await api(`/dishes/${dish.id}`, { method: "DELETE" }); onSaved(); }, "Đã xoá / ẩn món");
  };

  return (
    <Modal wide title={isNew ? "Thêm món" : `Sửa: ${dish.name}`} onClose={onClose} footer={<>
      {!isNew && <button className="btn danger" onClick={del}>Xoá</button>}
      <button className="btn" onClick={onClose}>Thôi</button>
      <button className="btn primary" disabled={busy || !f.name || f.price === ""} onClick={save}>Lưu</button>
    </>}>
      <Tabs value={tab} onChange={setTab} items={[["info", "Thông tin"], ["options", `Tuỳ chọn${options?.length ? ` (${options.length})` : ""}`], ["recipe", "Định mức NVL"]]} />
      {tab === "info" && (
        <div className="stack">
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="dish" style={{ padding: 0 }}><div className="thumb">{preview ? <img src={preview} alt="" /> : "🍽"}</div></div>
            <label className="btn grow" style={{ position: "relative" }}>
              📷 {file ? file.name : "Chọn ảnh món"}
              <input type="file" accept="image/*" style={{ position: "absolute", inset: 0, opacity: 0 }} onChange={(e) => setFile(e.target.files[0] || null)} />
            </label>
          </div>
          <div className="grid g2">
            <Field label="Tên món"><input className="input" value={f.name} onChange={set("name")} /></Field>
            <Field label="Giá (đ)"><input className="input" type="number" inputMode="numeric" min="0" step="1000" value={f.price} onChange={set("price")} /></Field>
            <Field label="Course (thứ tự lên món)">
              <select className="input" value={f.course} onChange={set("course")}>{COURSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </Field>
            <Field label="Trạm bếp">
              <select className="input" value={f.station} onChange={set("station")}>{STATIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </Field>
            <Field label="Danh mục">
              <select className="input" value={f.category_id} onChange={set("category_id")}>
                <option value="">— Không —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Thời gian làm (phút)"><input className="input" type="number" inputMode="numeric" min="1" value={f.prep_minutes} onChange={set("prep_minutes")} /></Field>
            <Field label="Gợi ý kết hợp (rượu / đồ uống)">
              <select className="input" value={f.pairing_dish_id} onChange={set("pairing_dish_id")}>
                <option value="">— Không —</option>
                {dishes.filter((d) => d.id !== dish.id).sort((a, b) => (a.course === "drink" ? -1 : 1) - (b.course === "drink" ? -1 : 1))
                  .map((d) => <option key={d.id} value={d.id}>{d.course === "drink" ? "🍷 " : ""}{d.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Mô tả"><textarea className="input" value={f.description} onChange={set("description")} /></Field>
          <div>
            <div className="small muted" style={{ marginBottom: 6 }}>Chất gây dị ứng</div>
            <div className="chips">
              {[...new Set([...ALLERGENS, ...f.allergens])].map((a) => (
                <button key={a} type="button" className={`chip bad ${f.allergens.includes(a) ? "on" : ""}`} onClick={() => toggleAl(a)}>{a}</button>
              ))}
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <input className="input grow" placeholder="Chất khác…" value={custom} onChange={(e) => setCustom(e.target.value)} />
              <button className="btn sm" disabled={!custom.trim()} onClick={() => { if (!f.allergens.includes(custom.trim())) setF({ ...f, allergens: [...f.allergens, custom.trim()] }); setCustom(""); }}>Thêm</button>
            </div>
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={!!f.is_signature} onChange={set("is_signature")} /> ★ Món signature</label>
            <label className="check"><input type="checkbox" checked={!!f.available} onChange={set("available")} /> Đang bán</label>
          </div>
        </div>
      )}
      {tab === "options" && <OptionsEditor options={options} setOptions={setOptions} />}
      {tab === "recipe" && (
        <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
          <div className="card-title"><h3>Định mức NVL cho 1 suất</h3>
            <button className="btn sm" onClick={() => setRecipe([...(recipe || []), { material_id: "", qty: "" }])}>+ Dòng</button>
          </div>
          {!recipe && <div className="muted small">Đang tải…</div>}
          {recipe?.length === 0 && <div className="muted small">Chưa khai định mức — món sẽ không trừ kho và không tự báo hết.</div>}
          <div className="stack">
            {recipe?.map((r, i) => {
              const m = materials.find((x) => x.id === Number(r.material_id));
              return (
                <div className="row" key={i}>
                  <select className="input grow" value={r.material_id} onChange={(e) => setRecipe(recipe.map((x, j) => (j === i ? { ...x, material_id: Number(e.target.value) } : x)))}>
                    <option value="">— Chọn NVL —</option>
                    {materials.map((mm) => <option key={mm.id} value={mm.id}>{mm.code} · {mm.name} ({mm.unit})</option>)}
                  </select>
                  <input className="input" style={{ width: 110 }} type="number" inputMode="decimal" step="0.001" min="0" placeholder="SL"
                    value={r.qty} onChange={(e) => setRecipe(recipe.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
                  <span className="small muted" style={{ width: 40 }}>{m?.unit}</span>
                  <button className="btn icon danger" aria-label="Xoá dòng" onClick={() => setRecipe(recipe.filter((_, j) => j !== i))}>✕</button>
                </div>
              );
            })}
          </div>
          {recipe?.length > 0 && (
            <p className="small muted" style={{ margin: "8px 0 0" }}>
              Giá vốn ước tính: <b>{vnd(cost)}</b>{f.price ? ` · Food cost ${Math.round((100 * cost) / Number(f.price))}%` : ""}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

function Categories({ categories, reload }) {
  const [name, setName] = useState("");
  const [run] = useAction();
  const dlg = useDialog();
  const rename = async (c) => {
    const n = await dlg.prompt("Đổi tên danh mục", { label: "Tên mới", value: c.name, yes: "Lưu" });
    if (n) run(() => api(`/categories/${c.id}`, { method: "PUT", body: { name: n } }).then(reload), "Đã đổi tên");
  };
  const del = async (c) => {
    if (await dlg.confirm(`Xoá danh mục ${c.name}? Món trong danh mục sẽ thành “không danh mục”.`, { danger: true, yes: "Xoá" }))
      run(() => api(`/categories/${c.id}`, { method: "DELETE" }).then(reload), "Đã xoá");
  };
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" placeholder="Tên danh mục mới" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={!name.trim()} onClick={() => run(() => api("/categories", { method: "POST", body: { name, sort: categories.length } }).then(() => { setName(""); reload(); }), "Đã thêm")}>Thêm</button>
      </div>
      <Table rows={categories} cols={[
        { key: "name", label: "Danh mục", primary: true },
        { key: "sort", label: "Thứ tự", num: true },
        { key: "a", label: "", actions: true, render: (c) => <>
          <button className="btn sm" onClick={() => rename(c)}>Sửa</button>
          <button className="btn sm danger" onClick={() => del(c)}>Xoá</button>
        </> },
      ]} />
    </div>
  );
}

export default function Menu() {
  const [tab, setTab] = useState("dishes");
  const [q, setQ] = useState("");
  const [course, setCourse] = useState("");
  const [dishes, reload] = useLoad(() => api(`/dishes?all=1${q ? `&q=${encodeURIComponent(q)}` : ""}${course ? `&course=${course}` : ""}`), [q, course]);
  const [allDishes] = useLoad(() => api("/dishes?all=1"));
  const [categories, reloadCats] = useLoad(() => api("/categories"));
  const [materials] = useLoad(() => api("/inventory/materials"));
  const [edit, setEdit] = useState(null);
  const [run] = useAction();

  const toggle = (d) => run(async () => {
    const form = new FormData();
    form.append("available", String(!d.available));
    await api(`/dishes/${d.id}`, { method: "PUT", form });
    reload();
  });

  return (
    <>
      <div className="page-head">
        <h1>Thực đơn</h1>
        <button className="btn primary" onClick={() => setEdit({})}>+ Thêm món</button>
      </div>
      <Tabs value={tab} onChange={setTab} items={[["dishes", "Món"], ["cats", "Danh mục"]]} />
      {tab === "cats" && categories && <Categories categories={categories} reload={reloadCats} />}
      {tab === "dishes" && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <input className="input grow" type="search" inputMode="search" placeholder="Tìm món (nhiều từ, không dấu)…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input grow" value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">Mọi course</option>
              {COURSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {!dishes && <div className="empty">Đang tải…</div>}
          {dishes?.length === 0 && <div className="empty">Không có món nào</div>}
          <div className="dishes">
            {dishes?.map((d) => (
              <div key={d.id} className={`card dish ${d.available ? "" : "off"}`}>
                <div className="thumb">{d.image_url ? <img src={d.image_url} alt="" loading="lazy" /> : "🍽"}</div>
                <div className="info">
                  <b>{d.is_signature ? "★ " : ""}{d.name}</b>
                  <span className="small muted">{COURSE[d.course]} · {STATION[d.station]} · {d.prep_minutes}′ · ⭐ {d.avg_rating || "–"}</span>
                  <span><b style={{ color: "var(--primary)" }}>{vnd(d.price)}</b> <span className="small muted">· bán 30 ngày: {d.sold_30d}</span></span>
                  {d.allergens?.length > 0 && <span className="small" style={{ color: "var(--bad)" }}>⚠️ {d.allergens.join(", ")}</span>}
                  <div className="row" style={{ marginTop: "auto" }}>
                    {!d.available ? <span className="badge">Đang ẩn</span>
                      : d.sold_out ? <span className="badge bad">Hết NVL</span>
                      : d.can_make !== null ? <span className={`badge ${d.can_make < 10 ? "warn" : "ok"}`}>Còn ~{d.can_make} suất</span>
                      : <span className="badge">Chưa có định mức</span>}
                    <span className="grow" />
                    <button className="btn sm" onClick={() => toggle(d)}>{d.available ? "Ẩn" : "Bán"}</button>
                    <button className="btn sm" onClick={() => setEdit(d)}>Sửa</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {edit && categories && materials && allDishes && (
        <DishModal dish={edit} dishes={allDishes} categories={categories} materials={materials} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />
      )}
    </>
  );
}
