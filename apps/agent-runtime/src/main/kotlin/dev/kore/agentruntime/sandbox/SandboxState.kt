package dev.kore.agentruntime.sandbox

enum class SandboxState { WARM, HELD, ARCHIVING, GONE }

enum class SandboxEvent { CLAIM, BEGIN_ARCHIVE, ARCHIVE_CONFIRMED }
