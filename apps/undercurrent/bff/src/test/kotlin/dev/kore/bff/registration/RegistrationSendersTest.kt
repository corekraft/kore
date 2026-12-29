package dev.kore.bff.registration

import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe

class RegistrationSendersTest :
    DescribeSpec({
        describe("the subjects setting") {
            it("lets a subject with no equals sign write only the product of the same name") {
                val sender = RegistrationSenders.parse("lanes").senderOf("lanes")!!
                sender.writes("lanes") shouldBe true
                sender.writes("undercurrent") shouldBe false
            }

            it("lets a subject with a list of products write only those products") {
                val sender =
                    RegistrationSenders.parse("lanes=undercurrent|pilot-product")
                        .senderOf("lanes")!!
                sender.writes("undercurrent") shouldBe true
                sender.writes("pilot-product") shouldBe true
                sender.writes("lanes") shouldBe false
            }

            it("lets a subject with a star write every product") {
                val sender = RegistrationSenders.parse("reader=*").senderOf("reader")!!
                sender.writes("undercurrent") shouldBe true
                sender.writes("pilot-product") shouldBe true
            }

            it("adds the products of two entries that name the same subject") {
                val senders = RegistrationSenders.parse("lanes=undercurrent,lanes=pilot-product")
                senders.senderOf("lanes")!!.writes("undercurrent") shouldBe true
                senders.senderOf("lanes")!!.writes("pilot-product") shouldBe true
            }

            it("has no sender for a subject that the setting does not name") {
                RegistrationSenders.parse("lanes=undercurrent").senderOf("other") shouldBe null
            }

            it("names each entry that has no subject or no product, and keeps the others") {
                val senders = RegistrationSenders.parse("lanes=undercurrent, =pilot, kore=, a=b||c")
                senders.malformed shouldContainExactly listOf("=pilot", "kore=", "a=b||c")
                senders.subjects shouldBe setOf("lanes")
            }

            it("has no subject when the setting is empty") {
                RegistrationSenders.parse("").subjects.shouldBeEmpty()
            }
        }
    })
