# AI trip planning

The planner sends a signed-in user's destination, trip length, budget category,
pace, and selected interests to the OpenAI Responses API. `OPENAI_API_KEY` is a
server-only secret. API usage is billed separately from a ChatGPT subscription.
`OPENAI_MODEL` is optional and defaults to `gpt-6.1-terra`.

The endpoint caps requests at five per account per hour per running app
instance. Production deployments should also apply a distributed rate limit at
the hosting edge. The generated itinerary is a draft and doesn't book services
or claim current hours, prices, or availability.
