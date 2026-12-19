package dev.kore.grants.lifecycle

import java.time.Duration
import java.time.Instant

val EXPIRY: Duration = Duration.ofDays(14)

enum class Channel {
    INBOX,
    AGENT,
    EMAIL,
}

fun expiresAt(createdAt: Instant): Instant = createdAt.plus(EXPIRY)

fun isExpired(createdAt: Instant, now: Instant): Boolean = !now.isBefore(expiresAt(createdAt))

fun noticesDue(
    createdAt: Instant,
    now: Instant,
    alreadySent: Set<Channel>,
    emailDelay: Duration = Duration.ofHours(24),
): Set<Channel> {
    if (isExpired(createdAt, now)) return emptySet()
    val due = mutableSetOf(Channel.INBOX, Channel.AGENT)
    if (!now.isBefore(createdAt.plus(emailDelay))) due.add(Channel.EMAIL)
    return due - alreadySent
}
