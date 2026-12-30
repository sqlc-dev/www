// The Go and the errors below are real sqlc 1.32.0 output for these queries
// (engine: postgresql, sql_package: pgx/v5), without the package and imports.
{
  const author = `type Author struct {
	ID   int64
	Name string
	Bio  pgtype.Text
}

`;
  const examples = [
    {
      tab: "Get one row",
      sql: `-- name: GetAuthor :one
SELECT id, name, bio
FROM authors
WHERE id = $1;`,
      bad: ["bio\n", "boi\n"],
      err: `query.sql:2:18: column "boi" does not exist`,
      go: author + `func (q *Queries) GetAuthor(ctx context.Context, id int64) (Author, error) {
	row := q.db.QueryRow(ctx, getAuthor, id)
	var i Author
	err := row.Scan(&i.ID, &i.Name, &i.Bio)
	return i, err
}`,
    },
    {
      tab: "Join two tables",
      sql: `-- name: ListBooks :many
SELECT books.title, books.published,
       authors.name AS author
FROM books
JOIN authors ON authors.id = books.author_id
WHERE authors.name = $1
ORDER BY books.published;`,
      bad: ["books.published,", "books.publish,"],
      err: `query.sql:2:21: column "publish" does not exist`,
      go: `type ListBooksRow struct {
	Title     string
	Published pgtype.Date
	Author    string
}

func (q *Queries) ListBooks(ctx context.Context, name string) ([]ListBooksRow, error) {
	rows, err := q.db.Query(ctx, listBooks, name)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var items []ListBooksRow
	for rows.Next() {
		var i ListBooksRow
		if err := rows.Scan(&i.Title, &i.Published, &i.Author); err != nil {
			return nil, err
		}
		items = append(items, i)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}`,
    },
    {
      tab: "Insert a row",
      sql: `-- name: CreateBook :one
INSERT INTO books (author_id, title, published)
VALUES ($1, $2, $3)
RETURNING *;`,
      bad: ["$1, $2, $3", "$1, $2"],
      err: `query.sql:1:1: INSERT has more target columns than expressions`,
      go: `type CreateBookParams struct {
	AuthorID  int64
	Title     string
	Published pgtype.Date
}

func (q *Queries) CreateBook(ctx context.Context, arg CreateBookParams) (Book, error) {
	row := q.db.QueryRow(ctx, createBook, arg.AuthorID, arg.Title, arg.Published)
	var i Book
	err := row.Scan(
		&i.ID,
		&i.AuthorID,
		&i.Title,
		&i.Published,
	)
	return i, err
}`,
    },
    {
      tab: "Update a row",
      sql: `-- name: UpdateBio :exec
UPDATE authors
SET bio = $1
WHERE id = $2;`,
      bad: ["UPDATE authors", "UPDATE author"],
      err: `query.sql:1:1: relation "author" does not exist`,
      go: `type UpdateBioParams struct {
	Bio pgtype.Text
	ID  int64
}

func (q *Queries) UpdateBio(ctx context.Context, arg UpdateBioParams) error {
	_, err := q.db.Exec(ctx, updateBio, arg.Bio, arg.ID)
	return err
}`,
    },
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const norm = (w) => w.replace(/_/g, "").toLowerCase();
  const words = (s) => new Set((s.match(/[A-Za-z_]\w*/g) || []).map(norm));
  const kw = {
    sql: /^(SELECT|FROM|WHERE|JOIN|ON|AS|ORDER|BY|INSERT|INTO|VALUES|RETURNING|UPDATE|SET|CREATE|TABLE|PRIMARY|KEY|NOT|NULL|REFERENCES|BIGSERIAL|bigint|text|date)$/,
    go: /^(type|struct|func|return|var|if|for|defer|nil|range|string|int64|error)$/,
  };
  // Color a snippet, and tag the names that also appear in `shared`.
  const paint = (src, lang, shared) =>
    src.replace(/(--[^\n]*)|("[^"\n]*")|([A-Za-z_]\w*)|([&<])/g, (m, c, s, w) => {
      if (c) return `<span class="cm">${esc(c)}</span>`;
      if (s) return `<span class="st">${esc(s)}</span>`;
      if (!w) return esc(m);
      if (kw[lang].test(w)) return `<span class="kw">${w}</span>`;
      return shared.has(norm(w)) ? `<span data-n="${norm(w)}">${w}</span>` : w;
    });

  const schema = $("schema").textContent;
  let at = 0, broken = false;

  const draw = () => {
    const e = examples[at];
    const code = words(e.go);
    const names = new Set([...words(e.sql + schema)].filter((w) => code.has(w)));
    $("schema").innerHTML = paint(schema, "sql", names);
    if (broken) {
      const [good, bad] = e.bad;
      const i = e.sql.indexOf(good);
      $("sql").innerHTML = paint(e.sql.slice(0, i), "sql", names) +
        `<u class="er">${esc(bad.trimEnd())}</u>` + bad.slice(bad.trimEnd().length) +
        paint(e.sql.slice(i + good.length), "sql", names);
      $("out").textContent = "Terminal";
      $("go").innerHTML = `$ sqlc generate\n# package db\n<span class="er">${esc(e.err)}</span>`;
    } else {
      $("sql").innerHTML = paint(e.sql, "sql", names);
      $("out").textContent = "Generated Go";
      $("go").innerHTML = paint(e.go, "go", names);
    }
    tabs.forEach((b, i) => b.setAttribute("aria-pressed", i === at));
    breaker.setAttribute("aria-pressed", broken);
    breaker.textContent = broken ? "Fix the query" : "Break the query";
  };

  const button = (text, click) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => { click(); draw(); });
    $("tabs").append(b);
    return b;
  };
  const tabs = examples.map((e, i) => button(e.tab, () => { at = i; }));
  const breaker = button("", () => { broken = !broken; });
  breaker.className = "break";
  $("tabs").hidden = false;
  draw();

  const panes = document.querySelector(".panes");
  panes.addEventListener("pointerover", (ev) => {
    const n = ev.target.dataset.n;
    panes.querySelectorAll("[data-n]").forEach((s) => s.classList.toggle("on", !!n && s.dataset.n === n));
  });
  panes.addEventListener("pointerleave", (ev) => {
    // A finger "leaves" when it lifts; keep the highlight until the next tap.
    if (ev.pointerType === "mouse") panes.querySelectorAll(".on").forEach((s) => s.classList.remove("on"));
  });

  document.querySelectorAll(".cmd button").forEach((b) => b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.parentNode.querySelector("code").textContent);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Couldn't copy";
    }
    setTimeout(() => { b.textContent = "Copy"; }, 1600);
  }));

  // Move the text along the letters. Two copies of the text make the loop seamless.
  const word = document.querySelector(".word");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let runs = [], frame = 0, visible = false, last = 0, pos = 0;
  const step = (t) => {
    pos += Math.min(t - last, 50) * 0.07;
    last = t;
    runs.forEach((r) => r.el.setAttribute("startOffset", (pos % r.len) - r.len));
    frame = requestAnimationFrame(step);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!visible || still.matches || !runs.length) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  document.fonts.ready.then(() => {
    runs = [...word.querySelectorAll("text")].map((text) => {
      const el = text.firstElementChild;
      const probe = text.cloneNode();
      probe.textContent = el.textContent;
      word.append(probe);
      const len = probe.getComputedTextLength();
      probe.remove();
      el.textContent = el.textContent.repeat(Math.ceil(1600 / len) + 1);
      return { el, len };
    });
    run();
  });
  const watch = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
  watch.observe(word);
  still.addEventListener("change", run);
}
