import { DurableObject } from "cloudflare:workers";

/**
 * Welcome to Cloudflare Workers! This is your first Durable Objects application.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your Durable Object in action
 * - Run `npm run deploy` to publish your application
 *
 * Learn more at https://developers.cloudflare.com/durable-objects
 */

/**
 * Env provides a mechanism to reference bindings declared in wrangler.jsonc within JavaScript
 *
 * @typedef {Object} Env
 * @property {DurableObjectNamespace} SESSION - The Durable Object namespace binding
 */

/** A Durable Object's behavior is defined in an exported Javascript class */
export class ChatSession extends DurableObject {
	/**
	 * The constructor is invoked once upon creation of the Durable Object, i.e. the first call to
	 * 	`DurableObjectStub::get` for a given identifier (no-op constructors can be omitted)
	 *
	 * @param {DurableObjectState} ctx - The interface for interacting with Durable Object state
	 * @param {Env} env - The interface to reference bindings declared in wrangler.jsonc
	 */
	constructor(ctx, env) {
		super(ctx, env);
		this.ctx = ctx; // store state
		this.env = env; // store bindings
	}

	/**
	 * The Durable Object exposes a fetch method that handles incoming requests
	 * @param {Request} request
	 */
	async fetch(request) {
		// Minimal change: handle POST with JSON input
		const { input } = await request.json();
		let history = (await this.ctx.storage.get("history")) || [];
		history.push({ role: "user", content: input });

		// Minimal AI call using Cloudflare Workers AI
		const response = await this.env.AI.run("@cf/meta/llama-3.3-70b-instruct", {
			messages: history
		});

		history.push({ role: "assistant", content: response.output_text });
		await this.ctx.storage.put("history", history);

		return new Response(JSON.stringify({ reply: response.output_text }), {
			headers: { "Content-Type": "application/json" }
		});
	}
}

export default {
	/**
	 * This is the standard fetch handler for a Cloudflare Worker
	 *
	 * @param {Request} request - The request submitted to the Worker from the client
	 * @param {Env} env - The interface to reference bindings declared in wrangler.jsonc
	 * @param {ExecutionContext} ctx - The execution context of the Worker
	 * @returns {Promise<Response>} The response to be sent back to the client
	 */
	async fetch(request, env, ctx) {
		const url = new URL(request.url);

		// Minimal change: route POST requests to Durable Object
		if (request.method === "POST" && url.pathname === "/chat") {
			const id = env.SESSION.idFromName("global"); // single global session
			const stub = env.SESSION.get(id);
			return stub.fetch(request);
		}

		// Serve a simple HTML chat page (keeping comments minimal)
		return new Response(`
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>AI Chatbot</title>
<style>
body { font-family: sans-serif; max-width: 600px; margin: 2rem auto; }
#chat { border: 1px solid #ccc; padding: 1rem; height: 300px; overflow-y: auto; }
input { width: 80%; padding: 0.5rem; }
button { padding: 0.5rem; }
</style>
</head>
<body>
<h1>AI Chatbot</h1>
<div id="chat"></div>
<input id="input" placeholder="Type your message...">
<button id="send">Send</button>
<script>
const chat=document.getElementById('chat');
const input=document.getElementById('input');
const send=document.getElementById('send');

send.onclick=async()=>{
  const text=input.value.trim();
  if(!text)return;
  chat.innerHTML+="<div><b>You:</b> "+text+"</div>";
  input.value="";
  const res=await fetch('/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:text})});
  const data=await res.json();
  chat.innerHTML+="<div><b>Bot:</b> "+data.reply+"</div>";
  chat.scrollTop=chat.scrollHeight;
};
</script>
</body>
</html>
`, { headers: { "Content-Type": "text/html" } });
	}
};
