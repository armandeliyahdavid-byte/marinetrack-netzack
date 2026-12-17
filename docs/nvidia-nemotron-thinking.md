# NVIDIA NIM — Nemotron 3.5 Lightning

Source officielle : https://docs.nvidia.com/nim/large-language-models/2.0.10/get-started/advanced/get-started-nemotron-3.5-lightning.html

Points vérifiés le 2026-10-02 :
- `chat_template_kwargs: {"enable_thinking": false}` désactive le raisonnement et rend tout le budget `max_tokens` disponible pour la réponse visible.
- `thinking_token_budget` ne sert que lorsque le raisonnement est activé ; il plafonne la partie raisonnement sur `/v1/chat/completions`.
- Le raisonnement et la réponse visible partagent le budget `max_tokens`; un budget insuffisant peut produire `finish_reason: "length"` et une réponse finale vide ou tronquée.
- La documentation recommande de vérifier `finish_reason: "stop"` et une réponse finale non vide.
- Pour ce cas structuré, conserver `chat_template_kwargs.enable_thinking=false`; ne pas ajouter `thinking_token_budget` puisque le raisonnement est désactivé.
