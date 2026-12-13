import type { StarterLessonSpec } from "./spec.js";

export const SAFETY_AND_CORRECTNESS_LESSONS: StarterLessonSpec[] = [
  {
    title: "Secrets built into the client bundle",
    context:
      "A web app called a paid third-party API directly from the browser, using a key from an environment variable. Within hours of deploying, the key was being used by strangers.",
    problem: "A secret API key was scraped from the site's JavaScript and abused.",
    mistake:
      "Put a server credential in a public build variable (`VITE_*` or `NEXT_PUBLIC_*`) and used it in browser code.",
    conceptExplanation:
      "Front-end code runs on the visitor's machine, so the browser must download everything it uses. At build time, tools like Vite and Next.js **replace** public environment variables with their literal values in the JavaScript they output. The prefix (`VITE_`, `NEXT_PUBLIC_`) isn't protection; it's an explicit *opt-in* to shipping that value to every visitor. Anyone can open devtools or the bundle file and read it. A secret can only stay secret on a server you control, which the browser talks to instead.",
    rootCause:
      "The build embedded the key's value in the shipped JavaScript, where every visitor could read it.",
    fixSummary:
      "Keep the key on the server and expose an endpoint that makes the call on the client's behalf, so the browser never holds the credential.",
    howToSpot:
      "Search the built output (the `dist` or `.next` folder, or the Sources tab in devtools) for the key or its prefix. Any secret that appears in browser-loaded files is already public.",
    relatedPitfalls:
      '- Source maps published to production that expose server-only code paths.\n- Secrets committed to the repo "temporarily" and left in git history.\n- Database credentials passed to client components in server-rendered props.',
    takeaway: "Client-bundled environment variables are public the moment you deploy.",
    mistakePattern: "Secret in bundle",
    whenNotApplicable:
      "Does not apply to values that are meant to be public, like analytics site IDs or a Supabase anon key protected by row-level security.",
    concepts: ["security", "build boundaries"],
    badCodeExample:
      "const key = import.meta.env.VITE_API_SECRET;\nawait fetch(api, { headers: { Authorization: key } });",
    goodCodeExample:
      "// The server route holds the secret; the browser never sees it.\nawait fetch('/api/proxy', { method: 'POST', body: formData });",
    codeExplanation:
      "The broken version ships the key inside the bundle. The fixed version keeps the key on the server and calls a proxy endpoint.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate what a `NEXT_PUBLIC_` prefix actually does to a variable's value at build time.",
        expectedAnswer:
          "It tells the build to inline the literal value into the client JavaScript, so the value ships to every visitor. It marks the value as public; it does not protect it.",
      },
      {
        question:
          "A teammate says a key in NEXT_PUBLIC_ is safe because the repo is private. What is the flawed assumption?",
        expectedAnswer:
          "Exposure comes from the deployed bundle, not the repo: every visitor downloads the JS, so any embedded value is public regardless of who can see the source.",
      },
    ],
  },
  {
    title: "Raw values interpolated into SQL",
    context:
      "A search box looked up users by name. Typing a name with an apostrophe, like O'Brien, caused a database error, and a security review showed the box could run arbitrary queries.",
    problem:
      "Some search input broke the query, and crafted input could change what the query did.",
    mistake: "Built the SQL statement by concatenating user input into the query text.",
    conceptExplanation:
      "A SQL database receives a statement as **text** and parses it to work out what is code (keywords, operators) and what is data (values). If you paste user input into that text, the parser can't tell your code from theirs. A quote in the input ends your string literal early, and whatever follows is parsed as SQL. That's SQL injection. **Bound parameters** solve it structurally: the statement is sent with placeholders like `?`, and the values are sent separately, so the database never parses them as code, whatever characters they contain.",
    rootCause:
      "User input became part of the SQL text, so its quotes and keywords changed the structure of the statement.",
    fixSummary:
      "Pass user values as bound parameters, so the driver sends them separately from the statement and they can never change the query's structure.",
    howToSpot:
      "Queries fail on input containing quotes (`O'Brien`), or the code builds SQL with `+` or template strings around variables. Search for string-built queries that include anything from a request.",
    relatedPitfalls:
      '- Dynamic `ORDER BY` or column names, which can\'t be parameters; map them through an allowlist instead.\n- ORM "raw" escape hatches like `queryRaw` with interpolated strings.\n- The same idea outside SQL: shell commands built from strings (command injection).',
    takeaway: "Bind parameters; never concatenate user input into SQL text.",
    mistakePattern: "SQL injection",
    whenNotApplicable:
      "Does not apply to trusted, developer-written fragments, like column names chosen from a fixed allowlist.",
    concepts: ["security", "SQL"],
    badCodeExample:
      'const sql = "SELECT * FROM users WHERE name = \'" + name + "\'";\ndb.query(sql);',
    goodCodeExample: "const sql = 'SELECT * FROM users WHERE name = ?';\ndb.query(sql, [name]);",
    codeExplanation:
      "In the broken version, a quote in the input ends the string literal early. In the fixed version the value travels as a parameter, so it stays data.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why escaping quotes by hand is weaker than using bound parameters.",
        expectedAnswer:
          "Escaping still mixes data into the SQL text and depends on handling every special case correctly. Parameters send the values separately, so the parser never treats them as code at all.",
      },
      {
        question:
          "Why is an allowlisted ORDER BY column name safe to interpolate while a user-typed value is not?",
        expectedAnswer:
          "The allowlist maps the user's choice to one of a few fixed, developer-written strings, so no user characters reach the SQL text. A raw value puts user characters straight into the statement.",
      },
    ],
  },
  {
    title: "Null check before the value exists",
    context:
      "A page loaded the current user and showed their settings. It had a null check for a missing user, yet it still crashed reading a property of `null` when the user wasn't found.",
    problem: "Code crashed reading a property of a null result despite having a null check.",
    mistake: "Checked for null before the asynchronous value had actually been assigned.",
    conceptExplanation:
      "Asynchronous code runs in **two moments**: now, and later when the promise resolves. A `.then(...)` callback doesn't pause the surrounding code; the lines after it run immediately, while the variable still holds its placeholder. A guard checks a variable at one specific moment, so a check placed *before* the assignment tests the placeholder, not the result. `await` makes the moments line up: execution pauses until the value exists, so a check on the next line tests the real result.",
    rootCause:
      "The guard ran against the placeholder before the request finished, so it never saw the real result.",
    fixSummary:
      "Await the result first and check it right where it arrives, so the guard tests the actual value instead of the placeholder.",
    howToSpot:
      "A null check exists but the crash happens anyway, usually only when the data is missing. Look at where the variable is assigned: if the assignment is inside `.then` or a callback, a guard outside it runs too early.",
    relatedPitfalls:
      "- Returning a variable that's assigned inside `.then`, which returns the placeholder.\n- Reading state immediately after calling a React state setter.\n- Checking `array.length` before an async push has happened.",
    takeaway: "Guard async results where they arrive, not where the variable is declared.",
    mistakePattern: "Wrong guard timing",
    whenNotApplicable:
      "Does not apply to synchronous values that are fully assigned before the check runs.",
    concepts: ["async timing", "null guards"],
    badCodeExample:
      "let user = null;\nloadUser().then((u) => {\n  user = u;\n});\nif (!user) return; // checks the placeholder\nshow(user.settings);",
    goodCodeExample: "const user = await loadUser();\nif (!user) return;\nshow(user.settings);",
    codeExplanation:
      "The broken version checks the placeholder before the request completes. The fixed version awaits first, so the check sees the real value.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why the line after `promise.then(...)` runs before the callback inside it.",
        expectedAnswer:
          "then() registers the callback and returns immediately; the callback runs later, when the promise resolves. The code after it keeps running in the meantime.",
      },
      {
        question:
          "A function sets `let result = null`, assigns it inside `.then`, and returns `result`. What does the caller get, and how do you fix it?",
        expectedAnswer:
          "The caller gets null, because the function returns before the callback runs. Make the function async and return `await` the value, or return the promise itself.",
      },
    ],
  },
  {
    title: "Cache key that ignores its inputs",
    context:
      "A server cached rendered profile pages to speed them up. After deploying, users started seeing someone else's profile, and edits didn't show up until the cache expired.",
    problem: "Users saw other people's data, and updates stayed hidden behind the cache.",
    mistake:
      "Cached a computed result under a fixed key that left out the inputs that produced it.",
    conceptExplanation:
      "A cache is a lookup table: a **key** goes in, a stored result comes out. It's only correct if two requests with the same key would always produce the same result. So the key must include **everything the result depends on**: the user, the language, the data version, and so on. Leave an input out, and different requests collide on the same entry, so whoever computed it first decides what everyone gets. Including a version or `updatedAt` value in the key also handles invalidation: when the data changes, the key changes, and the old entry is simply never read again.",
    rootCause:
      "The key was the same for every user, so the first user's rendered page was served to everyone who came after.",
    fixSummary:
      "Build the key from every input that affects the output, including a version, so different inputs get different entries and edits produce a fresh key.",
    howToSpot:
      "One user sees another user's data, or changes appear only after the cache expires. List what the cached function reads, then check whether each of those values is in the key.",
    relatedPitfalls:
      "- Memoizing with dependencies that miss a value, such as `useMemo` with incomplete deps.\n- CDN caching of personalized pages, which needs `Vary` or `Cache-Control: private`.\n- Keys built from object references instead of their contents.",
    takeaway: "A cache key must name everything the cached value depends on.",
    mistakePattern: "Cache key collision",
    whenNotApplicable:
      "Does not apply to values that don't depend on any input, like constants or pages that are identical for everyone.",
    concepts: ["caching", "cache invalidation"],
    badCodeExample:
      "const cached = cache.get('profile');\nif (cached) return cached;\nconst html = render(userId);\ncache.set('profile', html);",
    goodCodeExample:
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the lesson intentionally shows template-literal syntax as text
      "const key = `profile:${userId}:${updatedAt}`;\nconst cached = cache.get(key);\nif (cached) return cached;\nconst html = render(userId);\ncache.set(key, html);",
    codeExplanation:
      "The broken key gives every user the same entry. The fixed key includes the user and the data version, so users and edits can't collide.",
    reviewQuestions: [
      {
        question: "Explain to a teammate the rule for deciding what belongs in a cache key.",
        expectedAnswer:
          "Every input that can change the cached result must be in the key; if two requests could produce different results, they must not share a key.",
      },
      {
        question:
          "A cache serves stale rows after a database write. What key design makes manual invalidation unnecessary?",
        expectedAnswer:
          "Derive the key from the data's version or updated-at value, so a write changes the key itself and the next read looks up a fresh entry.",
      },
    ],
  },
  {
    title: "Mutating an object you were handed",
    context:
      "A helper added a filter to a set of search filters. Filters added on one screen started appearing on another screen that the user hadn't touched.",
    problem: "Changes made in one place showed up in unrelated places that used the same data.",
    mistake:
      "Modified the object passed into the function, and a shared default object, instead of returning a new one.",
    conceptExplanation:
      "In JavaScript, objects and arrays are passed **by reference**: a function receives a pointer to the same object the caller holds, not a copy. Writing `filters[name] = true` changes that one object, so every other holder of the reference sees the change too. That includes a module-level constant used as a default, which is a single object shared by every call that relies on it. (A default written inline, like `filters = {}`, is created fresh on every call in JavaScript, unlike in Python. But the moment a caller passes their own object in, the function mutates *theirs*.) Returning a new object leaves everyone's data untouched.",
    rootCause:
      "The function wrote into an object other code still held, including a module-level default shared by every call.",
    fixSummary:
      "Return a new object with the change applied (`{ ...filters, [name]: true }`), so callers' objects and shared defaults are never modified.",
    howToSpot:
      'Data changes "by itself" somewhere you never touched, often after calling an innocent-looking helper. Freeze the shared object in development (`Object.freeze`); the line that throws is the one mutating it.',
    relatedPitfalls:
      "- `array.sort()` and `array.reverse()`, which mutate in place; use `toSorted()` or copy first.\n- Mutating React state or props directly, which skips re-renders.\n- A shallow copy (`{ ...obj }`) still sharing nested objects.",
    takeaway: "Don't modify objects you were given; return a new one.",
    mistakePattern: "Shared mutable state",
    whenNotApplicable:
      "Does not apply to objects the function created itself, or to APIs whose documented purpose is to modify their argument.",
    concepts: ["state management", "references"],
    badCodeExample:
      "const DEFAULT_FILTERS = { archived: false };\n\nfunction addFilter(name, filters = DEFAULT_FILTERS) {\n  filters[name] = true; // mutates the caller's object or the shared default\n  return filters;\n}",
    goodCodeExample:
      "const DEFAULT_FILTERS = { archived: false };\n\nfunction addFilter(name, filters = DEFAULT_FILTERS) {\n  return { ...filters, [name]: true };\n}",
    codeExplanation:
      "The broken version writes into whichever object it received, including the shared default. The fixed version builds a new object and leaves its input untouched.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why changing an object inside a function can affect code outside it.",
        expectedAnswer:
          "Objects are passed by reference, so the function and its caller point to the same object. Changing it through one reference changes it for everyone holding it.",
      },
      {
        question:
          "In JavaScript, why does a `filters = {}` default not leak between calls, while `filters = DEFAULT_FILTERS` does?",
        expectedAnswer:
          "JavaScript evaluates the default expression on every call, so `{}` creates a new object each time. DEFAULT_FILTERS always refers to the same module-level object, so mutations to it persist across calls.",
      },
    ],
  },
  {
    title: "Rethrowing an error without its cause",
    context:
      "A background sync failed in production. The error report only said 'sync failed', pointing at a wrapper function, with no clue which call actually broke or why.",
    problem: "Error reports pointed at a wrapper instead of the code that actually failed.",
    mistake:
      "Caught the error and threw a brand-new one, dropping the original error and its stack trace.",
    conceptExplanation:
      "When you create an `Error`, JavaScript records a **stack trace** at that moment: the chain of calls that led to that exact line. `throw new Error('sync failed')` inside a `catch` creates a new error whose stack starts at your wrapper, and the original error, with the real failure location and message, is thrown away. You can keep both: rethrow the original unchanged (`throw error`), or wrap it with `new Error(message, { cause: error })`, which attaches the original so tools and logs can show the full chain.",
    rootCause:
      "The catch block replaced the original error with a new one that carried no link to it, so the real stack and message were lost.",
    fixSummary:
      "Wrap the original error as the `cause` (or rethrow it unchanged), so the report keeps both your context and the real failure location.",
    howToSpot:
      "Error reports always point at the same wrapper or helper function, with a generic message. Look for `catch` blocks that `throw new Error(...)` without passing `{ cause: error }`.",
    relatedPitfalls:
      "- Logging `error.message` only, which loses the stack.\n- `catch (e) { return null }`, which turns a failure into a confusing null later.\n- Promise chains that turn rejections into strings.",
    takeaway: "Keep the original error: rethrow it or attach it as the cause.",
    mistakePattern: "Error handling",
    whenNotApplicable:
      "Does not apply to deliberate boundaries that hide internal details from end users, as long as the original is still logged server-side.",
    concepts: ["error handling", "debugging"],
    badCodeExample: "try {\n  await sync();\n} catch (e) {\n  throw new Error('sync failed');\n}",
    goodCodeExample:
      "try {\n  await sync();\n} catch (e) {\n  throw new Error('sync failed', { cause: e });\n}",
    codeExplanation:
      "The broken version throws a fresh error with no link to the original. The fixed version chains the cause, so the real stack survives.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate where a JavaScript error's stack trace comes from, and why `throw new Error()` in a catch block loses the useful part.",
        expectedAnswer:
          "The stack is recorded when the Error object is created. A new Error in the catch records the wrapper's location, so unless the original is attached as the cause, the real failure point is lost.",
      },
      {
        question:
          "A wrapper must convert a network error into a domain error. What must it do so on-call engineers don't lose the original failure?",
        expectedAnswer:
          "Attach the original error as the cause, so the domain error carries the underlying stack and message.",
      },
    ],
  },
  {
    title: "Comparing dates in mixed timezones",
    context:
      'A once-a-day digest email checked whether it had already been sent "today". Some users received it twice in one day, and others went days without it.',
    problem: "A daily job ran twice for some users and not at all for others.",
    mistake: "Compared date strings produced in different timezones as if they named the same day.",
    conceptExplanation:
      "A timestamp is a single **instant** on a global timeline. A calendar date (\"Tuesday the 5th\") is that instant viewed from a particular **timezone**. At 23:30 in New York it's already the next day in UTC. `toDateString()` formats in the server's local timezone, while `toISOString()` always uses UTC, so two machines, or two functions on one machine, can label the same instant with different days. Comparing those labels compares two different calendars. Pick one timezone, usually UTC on servers, and derive every day boundary from it.",
    rootCause:
      'The "last sent" day and "today" were produced in different timezones, so the same instant could map to different days.',
    fixSummary:
      'Derive every day label in one timezone (UTC on the server), so "today" means the same thing everywhere it\'s compared.',
    howToSpot:
      "Bugs that appear only near midnight, only for users in certain regions, or after daylight-saving changes. Log the raw ISO timestamps next to the day labels; if the labels disagree for the same instant, timezones are mixed.",
    relatedPitfalls:
      "- `new Date('2024-03-05')` is parsed as UTC, while `new Date('2024-03-05T00:00')` is parsed as local time.\n- Adding 24 hours to get \"tomorrow\" across a daylight-saving change.\n- Storing local times without an offset in the database.",
    takeaway: "Compare dates as instants or in one timezone, never as ambiguous day strings.",
    mistakePattern: "Timezone handling",
    whenNotApplicable:
      "Does not apply to display formatting, which should use the user's own timezone on purpose.",
    concepts: ["dates", "UTC"],
    badCodeExample:
      "const today = new Date().toDateString(); // server's local day\nif (lastSent === today) return;",
    goodCodeExample:
      "const today = new Date().toISOString().slice(0, 10); // UTC day\nif (lastSent === today) return;",
    codeExplanation:
      "The broken version uses the server's local day, which may not match how lastSent was stored. The fixed version compares UTC days, one stable value everywhere.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate the difference between an instant in time and a calendar date.",
        expectedAnswer:
          "An instant is one point on a global timeline; a calendar date is how that instant looks in a particular timezone. The same instant can be different dates in different timezones.",
      },
      {
        question:
          "Why can `toISOString().slice(0, 10)` still disagree with a user's wall calendar near midnight?",
        expectedAnswer:
          "It gives the UTC day, and UTC midnight isn't the user's local midnight. It's a stable choice for servers, but anything user-facing must also account for the user's timezone.",
      },
    ],
  },
  {
    title: "Types that describe the happy path only",
    context:
      "A team typed an API response by looking at a few successful responses. The code compiled cleanly, then crashed in production for users whose accounts lacked an email address.",
    problem: "Code that type-checked crashed on a field the type promised would always exist.",
    mistake:
      "Declared a field as required because it appeared in the sample responses that were inspected.",
    conceptExplanation:
      "TypeScript checks your code against your **types**, not against reality. For data that comes from outside the program, such as API responses, files, or `JSON.parse`, the type is just a claim you make, and the compiler trusts it completely. If the claim is wrong, the compiler happily lets you write `user.email.toLowerCase()`, and it fails at runtime. Types for external data should follow the provider's **documented contract**, including optional and nullable fields, so the compiler forces you to handle the missing case. Runtime validation (for example with zod) turns the claim into a check.",
    rootCause:
      "The type promised that `email` was always present, so the compiler never asked for a fallback, and real responses without it crashed.",
    fixSummary:
      "Type the field as optional, as the API documents it, so the compiler requires handling the missing case before the value is used.",
    howToSpot:
      'Crashes like "cannot read properties of undefined" in code that type-checks, usually for unusual accounts or records. Compare the type with the API docs or a few real edge-case responses, not just one happy-path sample.',
    relatedPitfalls:
      "- `as SomeType` casts on parsed JSON, which assert without checking.\n- Assuming an array is never empty and using `items[0].id`.\n- API fields that become `null` when they're cleared.",
    takeaway:
      "Types for external data must follow the provider's contract, not one observed response.",
    mistakePattern: "Wrong assumption",
    whenNotApplicable:
      "Does not apply to fields the provider documents as guaranteed, or to types for data your own code creates.",
    concepts: ["TypeScript", "API contracts"],
    badCodeExample:
      "interface User {\n  email: string;\n}\nconst domain = user.email.split('@')[1];",
    goodCodeExample:
      "interface User {\n  email?: string;\n}\nconst domain = user.email?.split('@')[1] ?? 'unknown';",
    codeExplanation:
      "The broken type claims a guarantee the API never made. The optional type makes the compiler demand a fallback.",
    reviewQuestions: [
      {
        question: "Explain to a teammate why code that type-checks can still crash on API data.",
        expectedAnswer:
          "The compiler only checks code against the declared types. For external data the type is an unchecked claim, so if it's wrong, nothing catches it until runtime unless you validate.",
      },
      {
        question:
          "A typed consumer of your API keeps crashing on a field you send only sometimes. What does that tell you about your own API contract?",
        expectedAnswer:
          "The field's optionality is part of the contract and must be documented and typed. If it's required, the API must always send it; if not, consumers must handle its absence.",
      },
    ],
  },
  {
    title: "Silent failure with an empty catch",
    context:
      "A background worker processed jobs from a queue. One day it simply stopped making progress, and for days there was no error in any log while monitoring showed a healthy process.",
    problem: "A background job stopped working for days without any error being reported.",
    mistake: "Swallowed exceptions with an empty `catch` block.",
    conceptExplanation:
      'An exception is how code says "I could not do what you asked." A `catch` block decides what happens next, and an **empty** one decides: *nothing, and tell no one*. The failure still happened, but the program carries on as if it hadn\'t, so there\'s no log, no alert, and no retry. From the outside, "working" and "failing every time" now look identical. Monitoring can only report what the code makes visible, so a catch must at least record the error with enough context to act on.',
    rootCause:
      "The empty catch hid every failure, so a broken job was indistinguishable from a healthy one.",
    fixSummary:
      "Log every caught error with identifying context (and surface repeated failures to monitoring), so failures become visible the same day.",
    howToSpot:
      "Something stops happening, but no error appears anywhere. Search for `catch {}`, `catch (e) {}`, or `.catch(() => {})` on the code path that should be running.",
    relatedPitfalls:
      "- `.catch(() => {})` on promises.\n- Catching an error and returning a default value with no log.\n- Fire-and-forget async calls (no `await`), whose rejections nobody handles.",
    takeaway: "Every catch must at least log; silence turns failures into outages.",
    mistakePattern: "Error handling",
    whenNotApplicable:
      "Does not apply to catches that deliberately ignore an expected, harmless condition and say so in a comment.",
    concepts: ["error handling", "observability"],
    badCodeExample:
      "queue.on('job', async (job) => {\n  try {\n    await run(job);\n  } catch {}\n});",
    goodCodeExample:
      "queue.on('job', async (job) => {\n  try {\n    await run(job);\n  } catch (error) {\n    logger.error('job failed', { jobId: job.id, error });\n  }\n});",
    codeExplanation:
      "The broken version hides the failure completely. The fixed version records it with context, so a stuck queue is visible the same day.",
    reviewQuestions: [
      {
        question:
          "Explain to a teammate why an empty catch block is worse than letting the error crash the process.",
        expectedAnswer:
          "A crash is visible and gets restarted or investigated. An empty catch keeps the process running while it fails, so the problem stays hidden until its effects pile up.",
      },
      {
        question:
          "What is the minimal responsible catch, and what does it guarantee about your system?",
        expectedAnswer:
          "Log the error with identifying context. That guarantees failures are observable, which is the difference between fixing it today and discovering an outage next week.",
      },
    ],
  },
];
