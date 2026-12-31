package dev.kore.lanes.github

import java.net.http.HttpClient
import java.time.Duration

internal fun defaultGitHubHttpClient(): HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build()
