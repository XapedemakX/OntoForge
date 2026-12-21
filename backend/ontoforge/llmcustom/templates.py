"""Gabarits de départ des fournisseurs par code (L90). Aucun ne contient de clé : identifiants par variables déclarées.

Les appels AWS (``bedrock-runtime`` ``converse`` / ``converse_stream``, ``lambda`` ``invoke``) suivent la documentation de boto3
telle que connue au moment du lot : À VÉRIFIER sur la version de boto3 installée (noms des champs de réponse en particulier).
"""
from __future__ import annotations

OPENAI_COMPAT = '''"""Fournisseur compatible OpenAI (POST <base_url>/chat/completions).

Variables d'environnement déclarées : LLM_API_KEY (lue par ctx.env, jamais écrite dans ce code).
Réglage non secret (extra) : base_url, par exemple https://api.example.org/v1
"""


def create_provider(ctx):
    base = str(ctx.extra.get("base_url", "")).rstrip("/")
    key = ctx.env.get("LLM_API_KEY", "")

    class Provider:
        context_limit = 128000
        output_limit = 4096

        def complete(self, req):
            req.cancel.raise_if_cancelled()
            headers = {"content-type": "application/json"}
            if key:
                headers["authorization"] = "Bearer " + key
            payload = {"model": ctx.model, "max_tokens": req.max_tokens,
                       "messages": [{"role": "system", "content": req.system}, *req.messages]}
            if req.json_schema:
                payload["response_format"] = {"type": "json_object"}
            # ctx.post_json passe par la protection des adresses sortantes d'OntoForge et masque les secrets
            data = ctx.post_json(base + "/chat/completions", headers, payload)
            usage = data.get("usage") or {}
            req.usage.record(usage.get("prompt_tokens"), usage.get("completion_tokens"))
            return data["choices"][0]["message"]["content"] or ""

    return Provider()
'''

BEDROCK = '''"""AWS Bedrock (API Converse) avec boto3 — À VÉRIFIER sur la version de boto3 installée.

Package : boto3 (Paramètres > LLM > Packages, liste « boto3 »).
Variables d'environnement déclarées : AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (ou un rôle de l'hôte :
boto3 lit lui-même ces variables ; rien n'est écrit dans ce code).
Modèle : identifiant Bedrock du modèle ou du profil d'inférence.
"""


def create_provider(ctx):
    import boto3

    client = boto3.client("bedrock-runtime", region_name=ctx.env.get("AWS_REGION") or ctx.extra.get("region"))

    def convert(req):
        msgs = [{"role": m["role"], "content": [{"text": m["content"]}]} for m in req.messages if m["role"] in ("user", "assistant")]
        return dict(modelId=ctx.model, system=[{"text": req.system}], messages=msgs,
                    inferenceConfig={"maxTokens": req.max_tokens})

    class Provider:
        context_limit = 200000
        output_limit = 8192

        def complete(self, req):
            req.cancel.raise_if_cancelled()
            r = client.converse(**convert(req))
            u = r.get("usage") or {}
            req.usage.record(u.get("inputTokens"), u.get("outputTokens"))
            blocks = r["output"]["message"]["content"]
            return "".join(b.get("text", "") for b in blocks)

        def stream(self, req):
            r = client.converse_stream(**convert(req))
            for event in r["stream"]:
                if req.cancel.cancelled:
                    break
                delta = (event.get("contentBlockDelta") or {}).get("delta") or {}
                if delta.get("text"):
                    yield delta["text"]
                meta = event.get("metadata")
                if meta and meta.get("usage"):
                    req.usage.record(meta["usage"].get("inputTokens"), meta["usage"].get("outputTokens"))

    return Provider()
'''

LAMBDA = '''"""Appel d'une fonction AWS Lambda qui porte le modèle — À VÉRIFIER sur la version de boto3 installée.

Package : boto3. Variables déclarées : AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY.
Réglage non secret (extra) : function = nom ou ARN de la fonction.
Contrat supposé de la fonction : reçoit {system, messages, max_tokens, model}, rend {text, usage: {input_tokens, output_tokens}}.
"""
import json


def create_provider(ctx):
    import boto3

    client = boto3.client("lambda", region_name=ctx.env.get("AWS_REGION") or ctx.extra.get("region"))
    function = str(ctx.extra.get("function", ""))

    class Provider:
        context_limit = 100000
        output_limit = 4096

        def complete(self, req):
            req.cancel.raise_if_cancelled()
            event = {"system": req.system, "messages": req.messages, "max_tokens": req.max_tokens, "model": ctx.model}
            r = client.invoke(FunctionName=function, InvocationType="RequestResponse", Payload=json.dumps(event).encode("utf-8"))
            if r.get("FunctionError"):
                raise RuntimeError("la fonction Lambda a échoué : " + str(r.get("FunctionError")))
            body = json.loads(r["Payload"].read() or b"{}")
            return {"text": str(body.get("text", "")), "usage": body.get("usage") or {}}

    return Provider()
'''

ECHO = '''"""Fournisseur minimal, sans réseau : renvoie le dernier message. Sert à vérifier la chaîne (test, approbation, sélection)."""


def create_provider(ctx):
    class Provider:
        context_limit = 8000
        output_limit = 1000

        def complete(self, req):
            last = req.messages[-1]["content"] if req.messages else ""
            req.usage.record(input_tokens=len(last.split()), output_tokens=2)
            return "OK " + last[:200]

        def stream(self, req):
            yield "OK "
            yield (req.messages[-1]["content"] if req.messages else "")[:200]

    return Provider()
'''

TEMPLATES: dict[str, dict] = {
    "echo": {"code": ECHO, "env": [], "extra": {}, "model": "echo"},
    "openai_compat": {"code": OPENAI_COMPAT, "env": ["LLM_API_KEY"], "extra": {"base_url": "https://api.example.org/v1"}, "model": "gpt-4o"},
    "bedrock": {"code": BEDROCK, "env": ["AWS_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"], "extra": {},
                "model": "anthropic.claude-sonnet-model-id"},
    "lambda": {"code": LAMBDA, "env": ["AWS_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"], "extra": {"function": "my-llm-function"},
               "model": ""},
}
