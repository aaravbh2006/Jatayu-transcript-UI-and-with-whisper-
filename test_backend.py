import os
import time
import subprocess
import httpx

API_URL = "http://127.0.0.1:8000"
AUDIO_FILE_PATH = os.path.join("audio", "proper_test.m4a")

def wait_for_server(timeout=30):
    """Polls the server until it is ready."""
    print("Waiting for FastAPI server to start...")
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            response = httpx.get(f"{API_URL}/")
            # Even if it's a 404 (since we don't have a GET /), the server is alive
            if response.status_code in [200, 404]:
                print("Server is up and running!")
                return True
        except httpx.RequestError:
            time.sleep(1)
    return False

def main():
    if not os.path.exists(AUDIO_FILE_PATH):
        print(f"Error: Test audio file not found at '{AUDIO_FILE_PATH}'")
        return

    # Start FastAPI server as a subprocess using the virtual environment python
    python_exe = os.path.join("venv", "Scripts", "python.exe")
    server_process = subprocess.Popen(
        [python_exe, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True
    )

    try:
        # Give server time to load the model
        if not wait_for_server(timeout=45):
            print("Error: Server failed to start within timeout.")
            # Print server output for debugging
            stdout, _ = server_process.communicate(timeout=1)
            print(f"Server Output:\n{stdout}")
            return

        # Start HTTP client session with longer timeout for Pyannote + Google STT
        with httpx.Client(timeout=180.0) as client:
            # 1. Start session
            print("\n--- 1. Starting Session ---")
            res = client.post(f"{API_URL}/session/start")
            res_data = res.json()
            session_id = res_data["session_id"]
            print(f"Session started successfully. ID: {session_id}")

            # 2. Send Chunk 0
            print("\n--- 2. Uploading Chunk 0 (First upload of proper_test.m4a) ---")
            with open(AUDIO_FILE_PATH, "rb") as f:
                res = client.post(
                    f"{API_URL}/session/{session_id}/chunk",
                    data={"chunk_index": 0},
                    files={"file": (os.path.basename(AUDIO_FILE_PATH), f, "audio/mp4")}
                )
            
            if res.status_code != 200:
                print(f"Failed to upload Chunk 0: {res.text}")
                return
            
            chunk_data_0 = res.json()
            print("Chunk 0 Transcription result:")
            print(f"Chunk Text: '{chunk_data_0['chunk_text']}'")
            print("-" * 50)
            print("Full Rolling Transcript:")
            print(chunk_data_0['full_transcript'])

            # 3. Send Chunk 1 (to test append behavior)
            print("\n--- 3. Uploading Chunk 1 (Second upload of proper_test.m4a to test append) ---")
            with open(AUDIO_FILE_PATH, "rb") as f:
                res = client.post(
                    f"{API_URL}/session/{session_id}/chunk",
                    data={"chunk_index": 1},
                    files={"file": (os.path.basename(AUDIO_FILE_PATH), f, "audio/mp4")}
                )
            
            if res.status_code != 200:
                print(f"Failed to upload Chunk 1: {res.text}")
                return
                
            chunk_data_1 = res.json()
            print("Chunk 1 Transcription result:")
            print(f"Chunk Text: '{chunk_data_1['chunk_text']}'")
            print("-" * 50)
            print("Full Rolling Transcript:")
            print(chunk_data_1['full_transcript'])

            # 4. Get transcript explicitly
            print("\n--- 4. Getting Current Transcript via GET API ---")
            res = client.get(f"{API_URL}/session/{session_id}/transcript")
            print("Transcript fetched from server:")
            print(res.json()["transcript"])

            # 5. Stop the session
            print("\n--- 5. Stopping Session ---")
            res = client.post(f"{API_URL}/session/{session_id}/stop")
            print("Session Stop Response:")
            print(res.json())

    finally:
        print("\nStopping FastAPI server process...")
        server_process.terminate()
        try:
            server_process.wait(timeout=5)
            print("Server process terminated cleanly.")
        except subprocess.TimeoutExpired:
            server_process.kill()
            print("Server process force killed.")

if __name__ == "__main__":
    main()
