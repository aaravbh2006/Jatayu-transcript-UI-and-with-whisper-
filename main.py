import os
import uuid
import shutil
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from faster_whisper import WhisperModel

app = FastAPI(title="Jatayu Offline Audio Pipeline Backend")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directory to store session data
SESSIONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sessions")
os.makedirs(SESSIONS_DIR, exist_ok=True)

# Global Whisper model loaded on CPU
print("Loading Whisper Model ('small', CPU)...")
model = WhisperModel("small", device="cpu")
print("Whisper Model loaded successfully!")

@app.post("/session/start")
def start_session():
    """Starts a new recording session and returns a session ID."""
    session_id = str(uuid.uuid4())
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    chunks_dir = os.path.join(session_dir, "chunks")
    
    os.makedirs(chunks_dir, exist_ok=True)
    
    # Create empty transcript file
    transcript_path = os.path.join(session_dir, "transcript.txt")
    with open(transcript_path, "w", encoding="utf-8") as f:
        f.write("")
        
    return {"session_id": session_id, "message": "Session started"}

@app.post("/session/{session_id}/chunk")
async def upload_chunk(
    session_id: str,
    chunk_index: int = Form(...),
    file: UploadFile = File(...)
):
    """
    Accepts an audio chunk, saves it, transcribes it with vad_filter=True,
    appends the text to the session's transcript, and returns the results.
    """
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session not found")
        
    chunks_dir = os.path.join(session_dir, "chunks")
    
    # Extract file extension from uploaded file
    _, ext = os.path.splitext(file.filename)
    if not ext:
        ext = ".m4a"  # default fallback
        
    chunk_filename = f"chunk_{chunk_index}{ext}"
    chunk_path = os.path.join(chunks_dir, chunk_filename)
    
    # Save the chunk file
    with open(chunk_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    # Transcribe the saved audio chunk
    print(f"Transcribing session {session_id} chunk {chunk_index} from {chunk_path}...")
    try:
        segments, info = model.transcribe(chunk_path, vad_filter=True)
        chunk_text_list = []
        for segment in segments:
            chunk_text_list.append(segment.text)
        
        # Join words with spaces
        chunk_text = " ".join(chunk_text_list).strip()
    except Exception as e:
        print(f"Transcription error: {e}")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
        
    # Read existing transcript
    transcript_path = os.path.join(session_dir, "transcript.txt")
    existing_transcript = ""
    if os.path.exists(transcript_path):
        with open(transcript_path, "r", encoding="utf-8") as f:
            existing_transcript = f.read()
            
    # Append new chunk transcription to transcript if non-empty
    if chunk_text:
        # Add space/newline if existing transcript is not empty
        if existing_transcript:
            separator = "\n" if not existing_transcript.endswith("\n") else ""
            updated_transcript = existing_transcript + separator + chunk_text
        else:
            updated_transcript = chunk_text
            
        with open(transcript_path, "w", encoding="utf-8") as f:
            f.write(updated_transcript)
    else:
        updated_transcript = existing_transcript

    return {
        "session_id": session_id,
        "chunk_index": chunk_index,
        "chunk_text": chunk_text,
        "full_transcript": updated_transcript
    }

@app.get("/session/{session_id}/transcript")
def get_transcript(session_id: str):
    """Retrieves the current accumulated transcript for the session."""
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
    """Finalizes the session and returns the final transcript."""
    session_dir = os.path.join(SESSIONS_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session not found")
        
    transcript_path = os.path.join(session_dir, "transcript.txt")
    transcript = ""
    if os.path.exists(transcript_path):
        with open(transcript_path, "r", encoding="utf-8") as f:
            transcript = f.read()
            
    # At this point, in the future steps, we can trigger the summarization.
    return {
        "session_id": session_id,
        "status": "stopped",
        "final_transcript": transcript
    }

# Mount static files directory
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def read_index():
    return FileResponse("static/index.html")
