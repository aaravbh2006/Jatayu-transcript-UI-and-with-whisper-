import os
import uuid
import shutil
import json
import av
import wave
import httpx
from faster_whisper import WhisperModel
from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

load_dotenv()

app = FastAPI(title="Jatayu Audio Pipeline Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSIONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sessions")
os.makedirs(SESSIONS_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# Whisper Model (loaded once at startup for offline transcription)
# ---------------------------------------------------------------------------

WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")
print(f"[Whisper] Loading faster-whisper model '{WHISPER_MODEL_SIZE}' on CPU (int8)…")
whisper_model = WhisperModel(WHISPER_MODEL_SIZE, device="cpu", compute_type="int8")
print(f"[Whisper] Model loaded successfully.")


# ---------------------------------------------------------------------------
# Audio Utilities
# ---------------------------------------------------------------------------

def convert_to_wav(input_path: str, output_path: str):
    """Converts any audio file to 16 kHz mono WAV using PyAV."""
    try:
        container = av.open(input_path)
        if not container.streams.audio:
            raise ValueError("No audio stream found in the uploaded file")

        stream = container.streams.audio[0]
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)

        with wave.open(output_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            for frame in container.decode(stream):
                for rf in resampler.resample(frame):
                    wf.writeframes(rf.to_ndarray().tobytes())
            for rf in resampler.resample(None):
                wf.writeframes(rf.to_ndarray().tobytes())

        container.close()
    except Exception as e:
        raise RuntimeError(f"Audio conversion failed: {e}")


def concatenate_chunks_to_wav(chunk_paths: list, output_path: str):
    """Stitches multiple raw audio chunks into one 16 kHz mono WAV."""
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)

    with wave.open(output_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)

        for path in chunk_paths:
            if not os.path.exists(path):
                continue
            container = av.open(path)
            if not container.streams.audio:
                container.close()
                continue
            for frame in container.decode(container.streams.audio[0]):
                for rf in resampler.resample(frame):
                    wf.writeframes(rf.to_ndarray().tobytes())
            container.close()

        for rf in resampler.resample(None):
            wf.writeframes(rf.to_ndarray().tobytes())


def transcribe_wav(wav_path: str) -> str:
    """Returns plain-text transcription of a WAV file using faster-whisper (fully offline)."""
    try:
        segments, info = whisper_model.transcribe(
            wav_path,
            beam_size=5,
            language="en",
            vad_filter=True,           # skip silence for speed
            vad_parameters=dict(min_silence_duration_ms=500),
        )
        text = " ".join(seg.text.strip() for seg in segments).strip()
        if text:
            print(f"[Whisper] Transcribed ({info.duration:.1f}s audio): {text[:80]}…")
        return text
    except Exception as e:
        print(f"[Whisper] Transcription error: {e}")
        return ""


# ---------------------------------------------------------------------------
# Session Endpoints
# ---------------------------------------------------------------------------

@app.post("/session/start")
def start_session():
    """Creates a new session and returns its ID."""
    session_id = str(uuid.uuid4())
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    chunks_dir = os.path.join(session_dir, "chunks")
    os.makedirs(chunks_dir, exist_ok=True)

    with open(os.path.join(session_dir, "transcript.txt"), "w", encoding="utf-8") as f:
        f.write("")

    return {"session_id": session_id, "message": "Session started"}


@app.post("/session/{session_id}/chunk")
async def upload_chunk(
    session_id: str,
    chunk_index: int = Form(...),
    file: UploadFile = File(...),
):
    """
    Receives an audio chunk, converts it to WAV, transcribes it with
    Google Speech Recognition, appends the text to the session transcript,
    and returns the result.
    """
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session not found")

    chunks_dir = os.path.join(session_dir, "chunks")
    _, ext = os.path.splitext(file.filename or "")
    ext = ext or ".webm"

    chunk_path = os.path.join(chunks_dir, f"chunk_{chunk_index}{ext}")
    wav_path   = os.path.join(chunks_dir, f"chunk_{chunk_index}.wav")

    with open(chunk_path, "wb") as buf:
        shutil.copyfileobj(file.file, buf)

    print(f"[chunk {chunk_index}] Converting to WAV…")
    try:
        convert_to_wav(chunk_path, wav_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Audio conversion failed: {e}")

    print(f"[chunk {chunk_index}] Transcribing…")
    chunk_text  = transcribe_wav(wav_path)
    chunk_lines = [chunk_text] if chunk_text else []

    # Save chunk text to its own file to avoid race conditions
    chunk_text_path = os.path.join(chunks_dir, f"chunk_{chunk_index}.txt")
    if chunk_text:
        with open(chunk_text_path, "w", encoding="utf-8") as f:
            f.write(chunk_text)
            
    # For backward compatibility / live feed, return the chunk text directly
    updated = chunk_text

    return {
        "session_id":      session_id,
        "chunk_index":     chunk_index,
        "chunk_text":      chunk_text,
        "chunk_lines":     chunk_lines,
        "full_transcript": updated,
    }


@app.get("/session/{session_id}/transcript")
def get_transcript(session_id: str):
    """Returns the current accumulated transcript."""
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session not found")

    transcript_path = os.path.join(session_dir, "transcript.txt")
    transcript = ""
    if os.path.exists(transcript_path):
        with open(transcript_path, "r", encoding="utf-8") as f:
            transcript = f.read()

    return {"session_id": session_id, "transcript": transcript}


@app.post("/session/{session_id}/stop")
def stop_session(session_id: str):
    """Finalises the session and returns the complete transcript."""
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session not found")

    chunks_dir      = os.path.join(session_dir, "chunks")
    transcript_path = os.path.join(session_dir, "transcript.txt")

    # Archive raw chunks into one WAV (non-fatal)
    if os.path.exists(chunks_dir):
        raw_chunks = sorted(
            [f for f in os.listdir(chunks_dir)
             if f.startswith("chunk_") and not f.endswith(".wav")],
            key=lambda x: int(os.path.splitext(x)[0].split("_")[1]),
        )
        if raw_chunks:
            try:
                concatenate_chunks_to_wav(
                    [os.path.join(chunks_dir, f) for f in raw_chunks],
                    os.path.join(session_dir, "full_session.wav"),
                )
                print(f"[stop] Archived {len(raw_chunks)} chunks → full_session.wav")
            except Exception as e:
                print(f"[stop] Archive warning (non-fatal): {e}")

    final_transcript = ""
    if os.path.exists(chunks_dir):
        # Rebuild full transcript from individual chunk text files in chronological order
        text_files = sorted(
            [f for f in os.listdir(chunks_dir) if f.startswith("chunk_") and f.endswith(".txt")],
            key=lambda x: int(os.path.splitext(x)[0].split("_")[1])
        )
        texts = []
        for tf in text_files:
            with open(os.path.join(chunks_dir, tf), "r", encoding="utf-8") as f:
                content = f.read().strip()
                if content:
                    texts.append(content)
        
        final_transcript = "\n".join(texts)
        
        # Save the finalized transcript to the main file
        if final_transcript:
            with open(transcript_path, "w", encoding="utf-8") as f:
                f.write(final_transcript)

    return {
        "session_id":       session_id,
        "status":           "stopped",
        "final_transcript": final_transcript,
    }


# ---------------------------------------------------------------------------
# Ollama Summarize Endpoint
# ---------------------------------------------------------------------------

OLLAMA_URL   = os.getenv("OLLAMA_URL",   "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")


JEENA_SIKHO_PROMPT = """\
You are a clinical notes extraction AI. Given the transcript of a doctor-patient \
consultation, extract all medically relevant information and return it as a single \
valid JSON object that follows the Jeena Sikho schema exactly. Do NOT include any \
explanation, markdown fences, or extra text - only raw JSON.

Jeena Sikho schema fields to populate (use null for unknown fields, empty arrays [] for empty lists):
- doctorInfo: branchID, firstName, lastName, clinicName (branch/clinic identifiers belong here, NOT under patient)
- patientInfo: patientID, firstName, lastName, gender (Male/Female/Other), age, language, remarks
- metadata: visitId, visitType, timestamp
- vitals: bloodPressure (e.g. "120/80"), sugarLevel, temperature, heartRate
- patientPresentation: chiefComplaint (array of objects with complaint and confidence fields), \
symptoms (array), hpi (array), socialHistory (array), pastMedicalHistory (array), familyHistory (array)
- medications: currentMedication (YES/NO), doctorNotes, surgeryHistory, currentMedicines (array of objects with medicineName, medicineDosage, medicineFrequency, medicineTiming, medicineDuration)
- systemicReview: diabetes with status(YES/NO), yearsIfDiabetic, notes; \
bloodPressure with status(High BP/Low BP/No), remarks; thyroid with status(Hypothyroid/Hyperthyroid/No), remarks; \
allergy with types (array of objects with type: Food/Drug/Skin/Nil), details
- specializedHistory: \
gynaecHistory with cycle(Regular/Irregular), flow(Normal/Heavy/Scanty), pain, discharge, pregnancy, miscarriage, remarks; \
mentalHealth with symptoms(array of Anxiety/Depression/Sleep Issues/Stress), \
stressLevel(Mild/Moderate/Severe/None), doctorNotes; \
systemicNotes with gastro, respiratory, cardiac, nervous, urinary (each with symptoms array and remarks)
- physicalExamination: \
balanceMobility with sitting(Normal/Abnormal), standing(Normal/Abnormal), walking(Normal/Abnormal), remarks; \
pain with site, scale(0-10), characteristics(array), locationNotes, remarks; \
asthaVidhaPariksha with tongue, pulse, eyes, nails, vataNotes, pittaNotes, kaphaNotes, overallPrakriti
- investigations: radiology with findings(array), remarks; laboratory with tests(array), testsPrescribed, remarks; \
diagnosis with provisional, final, remarks
- treatmentPlan: patientEducation, prescribedMedicines (array of objects with medicineName, medicineDosage, medicineFrequency, medicineTiming, medicineDuration), diet, lifestyle, yogaPranayama, treatmentNotes
- progressMonitoring: visitNumber, followUpRequired(YES/NO), followUpDate, progressNotes, overallImprovement

CRITICAL RULES FOR EXTRACTION:
1. You will often be tested with incomplete transcripts or audio where only one person speaks.
2. If a detail is NOT EXPLICITLY MENTIONED in the transcript, you MUST output null or an empty array [].
3. DO NOT hallucinate, guess, or invent any details, symptoms, medicines, or plans.
4. "Nothing mentioned" or null is the BEST and ONLY correct response for missing information. If you invent information, you will be penalized.

5. MEDICATIONS: Understand the distinction between who is speaking. 
If the PATIENT says they are taking a medicine, put it under medications.currentMedicines. 
If the DOCTOR says a medicine (prescribing, recommending, changing dose), put it under treatmentPlan.prescribedMedicines.

Transcript:
%(transcript)s

Respond with only the JSON object."""


@app.post("/ollama/summarize")
async def ollama_summarize(payload: dict = Body(...)):
    """
    Accepts {"transcript": "..."} and calls the local Ollama model to extract
    structured Jeena Sikho clinical notes.  Returns {"jeena_sikho": {...}}.
    """
    transcript = payload.get("transcript", "").strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="transcript is required")

    prompt = JEENA_SIKHO_PROMPT % {"transcript": transcript}

    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            resp = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={
                    "model": OLLAMA_MODEL,
                    "prompt": prompt,
                    "system": (
                        "You are a clinical data extraction AI that outputs only valid JSON. "
                        "MEDICATIONS: Understand the distinction between who is speaking. "
                        "If the PATIENT says they are taking a medicine, put it under medications.currentMedicines. "
                        "If the DOCTOR says a medicine to prescribe or take, put it under treatmentPlan.prescribedMedicines."
                    ),
                    "stream": False,
                    "format": "json",
                },
            )
            resp.raise_for_status()
    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail=f"Cannot connect to Ollama at {OLLAMA_URL}. Is 'ollama serve' running?",
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=502, detail=f"Ollama error: {e.response.text[:500]}")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Ollama timed out (>300 s).")

    raw_text = resp.json().get("response", "").strip()
    print("[DEBUG BACKEND] Raw text from Ollama:", raw_text)

    # Strip markdown fences if the model wrapped its output
    if raw_text.startswith("```"):
        lines    = raw_text.splitlines()
        raw_text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

    try:
        jeena_sikho = json.loads(raw_text)
        print("[DEBUG BACKEND] Parsed jeena_sikho keys:", list(jeena_sikho.keys()))
        

        # Debug: show medication classification
        meds = jeena_sikho.get("medications", {})
        tx = jeena_sikho.get("treatmentPlan", {})
        print(f"[DEBUG MEDS] currentMedicines: {meds.get('currentMedicines', '(missing)')}")
        print(f"[DEBUG MEDS] prescribedMedicines: {tx.get('prescribedMedicines', '(missing)')}")
    except json.JSONDecodeError as e:
        print("[DEBUG BACKEND] JSON parse failed:", e)
        raise HTTPException(
            status_code=422,
            detail=f"Ollama returned invalid JSON: {e}. Raw: {raw_text[:300]}",
        )

    return {"jeena_sikho": jeena_sikho}



# ---------------------------------------------------------------------------
# Ollama Conversation Summary Endpoint
# ---------------------------------------------------------------------------

CONVERSATION_SUMMARY_PROMPT = """\
You are a medical scribe AI. Read the following doctor-patient consultation transcript \
and produce a concise, human-readable conversation summary. \
Return ONLY a valid JSON object — no markdown fences, no extra text.

JSON schema:
{
  "chiefConcern": "one sentence: why the patient came in",
  "keySymptoms": ["symptom 1", "symptom 2", ...],
  "historyHighlights": ["relevant past history or social context point", ...],
  "doctorAssessment": "one or two sentences: what the doctor concluded or observed",
  "planAndNextSteps": ["action item 1", "action item 2", ...],
  "urgencyLevel": "Low | Medium | High",
  "urgencyReason": "brief reason for the urgency level"
}

Use null for any field where information was not explicitly mentioned in the transcript.

CRITICAL RULES FOR SUMMARIZATION:
1. You will often be tested with incomplete transcripts where only one person speaks or where no doctor assessment/plan is present.
2. If a detail is NOT EXPLICITLY MENTIONED in the transcript, you MUST output null for that field.
3. DO NOT hallucinate, guess, or invent any details, assessments, or next steps.
4. "Nothing mentioned" or null is the BEST and ONLY correct response for missing information. If you invent information, you will be severely penalized.

Use plain, clear English — this summary is for a doctor to quickly review.

Transcript:
%(transcript)s

Respond with only the JSON object."""


@app.post("/ollama/conversation-summary")
async def ollama_conversation_summary(payload: dict = Body(...)):
    """
    Accepts {\"transcript\": \"...\"} and returns a human-readable structured
    summary of the doctor-patient conversation via the local Ollama model.
    Returns {\"summary\": { chiefConcern, keySymptoms, ... }}.
    """
    transcript = payload.get("transcript", "").strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="transcript is required")

    prompt = CONVERSATION_SUMMARY_PROMPT % {"transcript": transcript}

    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            resp = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": OLLAMA_MODEL, "prompt": prompt, "stream": False, "format": "json"},
            )
            resp.raise_for_status()
    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail=f"Cannot connect to Ollama at {OLLAMA_URL}. Is 'ollama serve' running?",
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=502, detail=f"Ollama error: {e.response.text[:500]}")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Ollama timed out (>300 s).")

    raw_text = resp.json().get("response", "").strip()

    if raw_text.startswith("```"):
        lines    = raw_text.splitlines()
        raw_text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

    try:
        summary = json.loads(raw_text)
    except json.JSONDecodeError as e:
        raise HTTPException(
            status_code=422,
            detail=f"Ollama returned invalid JSON: {e}. Raw: {raw_text[:300]}",
        )

    return {"summary": summary}


# ---------------------------------------------------------------------------
# Static files & root route
# ---------------------------------------------------------------------------

app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def read_index():
    return FileResponse("static/data.html")

