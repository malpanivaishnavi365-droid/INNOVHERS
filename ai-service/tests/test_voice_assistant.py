import asyncio
import unittest

from app.agents.voice_assistant import process_voice_conversation_turn
from app.schemas.agentic import VoiceConversationTurnRequest
from app.security.security_guard import detect_sensitive_data


class VoiceAssistantTests(unittest.TestCase):
    def test_detect_sensitive_data_captures_pii_and_allows_clean_complaint(self):
        self.assertIn("Aadhaar Number", detect_sensitive_data("Water leak, my Aadhaar is 1234 5678 9012"))
        self.assertIn("PAN Number", detect_sensitive_data("Road broken, PAN ABCDE1234F"))
        self.assertIn("Password / OTP / PIN", detect_sensitive_data("OTP is 998877 please help"))
        self.assertIn("Email Address", detect_sensitive_data("Contact citizen@example.com"))
        self.assertIn("Phone Number", detect_sensitive_data("Call me on 9876543210"))
        self.assertEqual(detect_sensitive_data("Broken water pipeline near Taroda bus stand since 3 days"), [])

    def test_voice_conversation_blocks_sensitive_data_and_completes_clean_flow(self):
        async def run():
            blocked = await process_voice_conversation_turn(
                VoiceConversationTurnRequest(
                    stage="INITIAL_COMPLAINT",
                    userText="Water leak in Taroda, my Aadhaar is 1234 5678 9012",
                    preferredLanguage="en",
                )
            )
            self.assertFalse(blocked.readyToSubmit)
            self.assertEqual(blocked.nextStage, "INITIAL_COMPLAINT")
            self.assertIn("Aadhaar Number", blocked.safetyNotice or "")

            t1 = await process_voice_conversation_turn(
                VoiceConversationTurnRequest(
                    stage="INITIAL_COMPLAINT",
                    userText="Paani pipeline leaking near Nanded bus stand since 3 days",
                    preferredLanguage="en",
                )
            )
            self.assertEqual(t1.nextStage, "AWAIT_REGISTER_PERMISSION")
            self.assertIn("Would you like me to register this complaint?", t1.assistantText)
            self.assertEqual(t1.ttsStatus, "SYNTHESIZED")
            self.assertTrue(bool(t1.audioBase64))

            t2 = await process_voice_conversation_turn(
                VoiceConversationTurnRequest(
                    sessionId=t1.sessionId,
                    stage=t1.nextStage,
                    userText="No, cancel it",
                    preferredLanguage="en",
                    state=t1.state,
                )
            )
            self.assertTrue(t2.cancelled)
            self.assertFalse(t2.readyToSubmit)
            self.assertEqual(t2.nextStage, "CANCELLED")

        asyncio.run(run())


if __name__ == "__main__":
    unittest.main()
