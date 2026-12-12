# Verdict-carry replay, case A

This note is the one file of the replay pull request for the carry case. It
holds no decision and no content for main. The pull request is a replay in a
throwaway clone, and it is closed unmerged.

The case: the judge gives a send-back on the first head of this pull request.
Main then changes other files. A clean merge of main gives the second head. With
the verdict-carry flag on in the local overlay, the judge carries the send-back
across that merge.

Tracked in [Prove verdict-carry in local with one carry and one refusal, then turn it on](https://github.com/corekraft/kore/issues/5097).
