package dev.kore.grants.service

import dev.kore.grants.lifecycle.Channel

interface NoticeSink {
    fun send(channel: Channel, request: GrantRequest)
}

data class NoticeCall(val channel: Channel, val request: GrantRequest)

class RecordingNoticeSink : NoticeSink {
    val calls = mutableListOf<NoticeCall>()

    override fun send(channel: Channel, request: GrantRequest) {
        calls += NoticeCall(channel, request)
    }
}
