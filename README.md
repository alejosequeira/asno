# Pendientes

Mi lista de pendientes para sacarme todo de la cabeza. Está separada en **Laboral** y **Personal**, con proyectos, componentes adentro de cada proyecto, prioridades, fechas, notas con links, subtareas y un historial de comentarios.

También se puede cargar desde Claude: la app tiene un endpoint MCP propio, así que en cualquier chat alcanza con decir "anotá X en el proyecto Y".

**Stack:** Next.js en Vercel, más Supabase (Postgres y login por email). Todo entra en los planes gratuitos.

---

## Uso rápido

- **Anotar:** escribí en la barra de arriba y apretá Enter. Atajos:
  - `!a` `!m` `!b` → prioridad alta / media / baja
  - `#wsr` → proyecto (alcanza con el comienzo del nombre, sin espacios)
  - `@hoy` `@mañana` `@viernes` `@20/12` → fecha límite
  - Ejemplo: `Revisar pesos AHP #ranking !a @viernes`
- **Vistas:** Bandeja de entrada (lo que no tiene proyecto), Prioridad alta, Próximos 7 días, Todo, y cada área y proyecto.
- **Componentes:** dentro de un proyecto, "+ componente" (por ejemplo WSR › Testing dApp). La vista del proyecto muestra también los pendientes de sus componentes.
- **Celular:** abrila en el navegador y usá "Agregar a pantalla de inicio" para tenerla como app.

---

## Instalación (una sola vez, unos 15 minutos)

### 1. Supabase (base de datos y login)

1. Creá un proyecto gratis en <https://supabase.com>.
2. **SQL Editor** → New query → pegá el contenido de [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
3. **Project Settings → API** (o **API Keys**). Anotá estos valores:
   - Project URL
   - `anon` / publishable key (es pública)
   - `service_role` / secret key (**es secreta**: solo va en Vercel)

### 2. Vercel (hosting)

1. En <https://vercel.com> → **Add New → Project** → importá este repo de GitHub.
2. En **Environment Variables** cargá:
   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |
3. **Deploy**. Te queda una URL tipo `https://pendientes-xxx.vercel.app`.

### 3. Login

1. En Supabase → **Authentication → URL Configuration**:
   - **Site URL:** tu URL de Vercel
   - **Redirect URLs:** tu URL de Vercel (y `http://localhost:3000` si vas a correrla local)
2. Entrá a la app, poné tu email y abrí el link que te llega.
3. **Importante:** después del primer login andá a **Authentication → Sign In / Providers** y desactivá **Allow new users to sign up**. Así nadie más puede crearse una cuenta. Igual no vería tus datos, pero mejor cerrarlo.

### 4. Conector para Claude (para dictarle pendientes)

1. En Supabase → **Authentication → Users**, copiá el **UID** de tu usuario.
2. Generá un secreto largo, por ejemplo con `openssl rand -hex 24`.
3. En Vercel → **Settings → Environment Variables**, agregá:
   | Variable | Valor |
   |---|---|
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key |
   | `OWNER_USER_ID` | tu UID |
   | `MCP_SECRET` | el secreto que generaste (mínimo 16 caracteres) |
4. **Deployments → Redeploy** para que tome las variables.
5. En claude.ai → **Settings → Connectors → Add custom connector**:
   - Nombre: `Pendientes`
   - URL: `https://<tu-app>.vercel.app/api/mcp/<MCP_SECRET>`

Listo. En un chat podés decir *"anotá en WSR › Testing dApp: agregar el link X al wizard, prioridad alta"*.

> La URL del conector lleva el secreto adentro, así que tratala como una contraseña. Si se filtra, cambiá `MCP_SECRET` en Vercel, hacé redeploy y actualizá la URL en claude.ai.

**Herramientas que ve Claude:** `list_projects`, `list_tasks`, `get_task`, `add_task`, `update_task` (también para completar), `add_comment` y `create_project`.

---

## Correr local

```bash
cp .env.example .env.local   # y completar los valores
npm install
npm run dev
```

## Notas

- El plan gratuito de Supabase **pausa el proyecto después de 7 días sin uso**. Si pasa, entrás al dashboard de Supabase y lo reactivás con un click. Usándola seguido no pasa.
- La seguridad de los datos la da Postgres (Row Level Security): cada usuario solo ve lo suyo. El endpoint MCP usa la service key y siempre filtra por `OWNER_USER_ID`.
- Al borrar un proyecto, sus pendientes no se borran: vuelven a la bandeja de entrada.

---

## Widget para iPhone (Scriptable, gratis)

1. En Vercel agregá la variable `WIDGET_SECRET` (una cadena larga al azar, **distinta** de `MCP_SECRET`) y hacé Redeploy. Este secreto solo permite **leer**.
2. Instalá **Scriptable** desde el App Store.
3. En Scriptable: **+** → pegá el contenido de [`widget/Pendientes.js`](widget/Pendientes.js) → nombre `Pendientes`.
4. Ejecutalo una vez (▶︎): te pide el `WIDGET_SECRET` y lo guarda en el Keychain del iPhone.
5. Pantalla de inicio → mantener apretado → **Editar → Agregar widget → Scriptable** (mediano o grande) → mantenelo apretado → **Editar widget** → Script: `Pendientes`.

Muestra pendientes abiertos de prioridad alta y los que vencen en los próximos 7 días (los vencidos en rojo). Se actualiza cada ~30 min (iOS decide el momento exacto). Tocar el widget abre la app.

---

## Anotar con la voz y con IA

La app entiende frases en castellano ("revisar pesos del AHP el viernes, urgente, proyecto ranking") y saca fecha, prioridad, proyecto y área. Si dictás varias cosas juntas, crea un pendiente por cada una.

- **IA:** usa Claude Haiku 5.5 si está configurada `ANTHROPIC_API_KEY` (cuesta centavos por mes). Sin key, o si la API falla, usa reglas simples.
- **En la app:** 🎤 para dictar (Chrome en compu) o ✨ para mandar a la IA lo que escribiste (sirve con el micrófono del teclado del iPhone).
- **Siri:** endpoint `POST /api/anotar?format=text` con header `x-anotar-secret` y cuerpo JSON `{"text": "..."}`. Responde la frase de confirmación para que Siri la lea.

Variables nuevas en Vercel: `ANTHROPIC_API_KEY`, `ANOTAR_SECRET` (largo, al azar, distinto de los otros).

### Atajo de Siri "Anotar pendiente"
1. App **Atajos** → **+** → nombre: `Anotar pendiente`.
2. Acción **Pedir datos** → tipo Texto → pregunta: `¿Qué querés anotar?`
3. Acción **Obtener contenido de URL**:
   - URL: `https://asno-ten.vercel.app/api/anotar?format=text`
   - Método: **POST**
   - Encabezados: `x-anotar-secret` = tu `ANOTAR_SECRET`
   - Cuerpo: **JSON** → campo `text` (Texto) = variable **Datos proporcionados**
4. Acción **Mostrar resultado** → elegí la variable **Contenido de la URL**.

Uso: "Oye Siri, anotar pendiente". También se puede poner en la pantalla de bloqueo, el Centro de control o el botón de acción (iOS 18+).
