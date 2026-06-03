from faster_whisper import WhisperModel

# Load model on CPU
model = WhisperModel("small", device="cpu")

# Transcribe audio
segments, info = model.transcribe("audio/proper_test.m4a")

# Collect transcript
transcript = ""

for segment in segments:
    transcript += segment.text + "\n"

# Save transcript
with open("transcript.txt", "w", encoding="utf-8") as f:
    f.write(transcript)

print("Transcript saved to transcript.txt")