// State Variables
let sessionId = null;
let chunkIndex = 0;
let mediaRecorder = null;
let micStream = null;
let isRecording = false;
let activeUploads = 0;

// Intervals & Timers
let chunkIntervalId = null;
let timerIntervalId = null;
let startTime = null;

// DOM Elements
const recordBtn = document.getElementById('record-btn');
const stopBtn = document.getElementById('stop-btn');
const sessionStatus = document.getElementById('session-status');
const recordingTimer = document.getElementById('recording-timer');
const intervalSelect = document.getElementById('interval-select');
const sessionIdDisplay = document.getElementById('session-id-display');
const chunksCount = document.getElementById('chunks-count');
const transcriptContainer = document.getElementById('transcript-container');
const summaryContainer = document.getElementById('summary-container');
const clearTranscriptBtn = document.getElementById('clear-transcript-btn');

// Event Listeners
recordBtn.addEventListener('click', toggleRecording);
stopBtn.addEventListener('click', stopSession);
clearTranscriptBtn.addEventListener('click', clearTranscriptDisplay);

// Disable interval select while recording
function toggleConfigControls(disabled) {
    intervalSelect.disabled = disabled;
}

// Format timer helper
function formatTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const seconds = (totalSeconds % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
}

// Toggle Recording State
async function toggleRecording() {
    if (!isRecording) {
        await startSession();
    } else {
        // Stop record button acts as standard stop
        await stopSession();
    }
}

// Start Session & Recording
async function startSession() {
    try {
        // 1. Get Mic Stream
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        // 2. Call backend to start session
        sessionStatus.innerText = 'Starting...';
        sessionStatus.className = 'badge processing';
        
        const response = await fetch('/session/start', { method: 'POST' });
        if (!response.ok) {
            throw new Error(`Failed to start session on backend: ${response.statusText}`);
        }
        
        const data = await response.json();
        sessionId = data.session_id;
        chunkIndex = 0;
        isRecording = true;
        
        // Update UI
        sessionIdDisplay.innerText = sessionId;
        chunksCount.innerText = '0';
        recordBtn.className = 'record-btn recording';
        stopBtn.disabled = false;
        sessionStatus.innerText = 'Recording';
        sessionStatus.className = 'badge recording';
        toggleConfigControls(true);
        
        // Reset transcript and summary displays
        transcriptContainer.innerHTML = '';
        summaryContainer.innerHTML = `
            <div class="empty-state">
                <i data-lucide="file-text" class="empty-icon"></i>
                <p>Session is active.</p>
                <p class="empty-sub">Stop recording to generate clinical summary.</p>
            </div>
        `;
        lucide.createIcons();

        // 3. Initialize Audio Recording
        setupMediaRecorder();

        // 4. Start Timers
        startTime = Date.now();
        timerIntervalId = setInterval(() => {
            const elapsed = Date.now() - startTime;
            recordingTimer.innerText = formatTime(elapsed);
        }, 1000);

        // 5. Start Chunk Interval (stop and restart to guarantee valid audio file headers)
        const intervalMs = parseInt(intervalSelect.value);
        chunkIntervalId = setInterval(() => {
            if (mediaRecorder && mediaRecorder.state === 'recording') {
                console.log(`Interval reached: stopping recorder to finalize chunk ${chunkIndex}`);
                mediaRecorder.stop(); // This triggers ondataavailable and onstop events
            }
        }, intervalMs);

    } catch (err) {
        console.error('Error starting session:', err);
        alert(`Could not start session: ${err.message}. Please check microphone permissions.`);
        resetUIIde();
    }
}

// Initialize Media Recorder
function setupMediaRecorder() {
    // We use standard MediaRecorder. Whisper supports webm/ogg/mp4 formats
    mediaRecorder = new MediaRecorder(micStream);
    
    mediaRecorder.ondataavailable = async (event) => {
        if (event.data && event.data.size > 0) {
            const currentChunkIdx = chunkIndex;
            chunkIndex++;
            uploadAudioChunk(event.data, currentChunkIdx);
        }
    };
    
    mediaRecorder.onstop = () => {
        // If we are still in recording mode, restart it immediately to capture the next chunk
        if (isRecording) {
            console.log('Recorder stopped. Restarting for next chunk.');
            mediaRecorder.start();
        }
    };
    
    // Start initial chunk recording
    mediaRecorder.start();
}

// Upload Audio Chunk to FastAPI
async function uploadAudioChunk(blob, index) {
    if (!sessionId) return;
    
    console.log(`Uploading chunk ${index} (${blob.size} bytes)...`);
    activeUploads++;
    
    // Remove empty state if present
    const emptyState = transcriptContainer.querySelector('.empty-state');
    if (emptyState) {
        transcriptContainer.innerHTML = '';
    }
    
    // Create a visual placeholder with a loading indicator in the transcript
    const lineDiv = document.createElement('div');
    lineDiv.id = `chunk-bubble-${index}`;
    lineDiv.className = 'transcript-line processing';
    
    const timestamp = formatTime(Date.now() - startTime);
    lineDiv.innerHTML = `
        <div class="meta" style="color: var(--accent-cyan)">Chunk #${index} (${timestamp}) — Transcribing...</div>
        <div class="text" style="color: var(--text-muted);">
            <span class="pulse-text">Uploading and processing audio chunk...</span>
        </div>
    `;
    transcriptContainer.appendChild(lineDiv);
    transcriptContainer.scrollTop = transcriptContainer.scrollHeight;
    
    // Create form data
    const formData = new FormData();
    formData.append('chunk_index', index);
    
    // Set appropriate file extension and mime type
    const ext = mediaRecorder.mimeType.includes('mp4') ? 'mp4' : 'webm';
    formData.append('file', blob, `chunk_${index}.${ext}`);
    
    try {
        const response = await fetch(`/session/${sessionId}/chunk`, {
            method: 'POST',
            body: formData
        });
        
        if (!response.ok) {
            throw new Error(`Upload failed: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log(`Chunk ${index} uploaded successfully. Text: ${data.chunk_text}`);
        
        // Update chunks count
        chunksCount.innerText = index + 1;
        
        // Update the visual placeholder with the completed text
        updateTranscriptLine(index, data.chunk_text);
        
    } catch (err) {
        console.error(`Error uploading chunk ${index}:`, err);
        updateTranscriptLine(index, `[Error transcribing chunk: ${err.message}]`, true);
    } finally {
        activeUploads--;
    }
}

// Update the placeholder transcript bubble once transcription returns
function updateTranscriptLine(index, text, isError = false) {
    const bubble = document.getElementById(`chunk-bubble-${index}`);
    if (!bubble) return;
    
    bubble.className = 'transcript-line' + (isError ? ' error' : '');
    
    const timestamp = formatTime(Date.now() - startTime);
    
    if (isError) {
        bubble.innerHTML = `
            <div class="meta" style="color: var(--accent-red)">Chunk #${index} (${timestamp}) — Error</div>
            <div class="text" style="color: var(--accent-red)">${text}</div>
        `;
    } else {
        // Mute silent bubbles slightly for a premium feel
        if (!text) {
            bubble.style.opacity = 0.55;
            bubble.innerHTML = `
                <div class="meta">Chunk #${index} (${timestamp})</div>
                <div class="text" style="font-style: italic; color: var(--text-muted)">[No speech detected]</div>
            `;
        } else {
            bubble.innerHTML = `
                <div class="meta" style="color: var(--accent-cyan)">Chunk #${index} (${timestamp})</div>
                <div class="text">${text}</div>
            `;
        }
    }
    
    transcriptContainer.scrollTop = transcriptContainer.scrollHeight;
}

// Legacy Append function (retained for backward compatibility or direct calls)
function appendTranscriptLine(index, text, isError = false) {
    updateTranscriptLine(index, text, isError);
}

// Stop Session
async function stopSession() {
    if (!isRecording) return;
    
    console.log('Stopping recording session...');
    sessionStatus.innerText = 'Stopping...';
    sessionStatus.className = 'badge processing';
    
    isRecording = false;
    
    // Clear intervals
    clearInterval(chunkIntervalId);
    clearInterval(timerIntervalId);
    
    // Stop recording stream
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    
    if (micStream) {
        micStream.getTracks().forEach(track => track.stop());
    }

    // Wait for all background chunk transcribing uploads to finish
    if (activeUploads > 0) {
        console.log(`Waiting for ${activeUploads} active uploads to finish...`);
        sessionStatus.innerText = 'Finishing...';
        while (activeUploads > 0) {
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }
    
    // Call backend stop session
    try {
        const response = await fetch(`/session/${sessionId}/stop`, { method: 'POST' });
        if (!response.ok) {
            throw new Error(`Failed to stop session: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('Session stopped successfully:', data);
        
        // Display final summary block (For Step 2, this is just the final transcript)
        displaySummary(data.final_transcript);
        
    } catch (err) {
        console.error('Error stopping session:', err);
        alert(`Error stopping session: ${err.message}`);
    } finally {
        resetUIIde();
    }
}

// Display Summary Result
function displaySummary(finalTranscript) {
    summaryContainer.innerHTML = `
        <div class="summary-content">
            <div class="stat-row" style="margin-bottom: 1.5rem;">
                <span class="stat-label">Session Status:</span>
                <span class="stat-value" style="color: var(--accent-emerald)">Completed & Saved</span>
            </div>
            
            <h3 style="font-size: 0.95rem; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 0.75rem;">Full Cumulative Transcript:</h3>
            <div style="background: rgba(0,0,0,0.2); padding: 1rem; border-radius: 12px; border: 1px solid var(--border-color); font-size: 0.9rem; line-height: 1.6; max-height: 200px; overflow-y: auto;">
                ${finalTranscript || '<i>No transcript data recorded.</i>'}
            </div>
            
            <div style="margin-top: 1.5rem; text-align: center; font-size: 0.85rem; color: var(--text-muted);">
                <i data-lucide="check-circle" style="vertical-align: middle; width: 16px; height: 16px; color: var(--accent-emerald); margin-right: 0.25rem;"></i>
                Transcript finalized locally in sessions/ directory.
            </div>
        </div>
    `;
    lucide.createIcons();
}

// Reset UI state to idle
function resetUIIde() {
    isRecording = false;
    sessionId = null;
    recordBtn.className = 'record-btn idle';
    stopBtn.disabled = true;
    sessionStatus.innerText = 'Idle';
    sessionStatus.className = 'badge idle';
    toggleConfigControls(false);
}

// Clear UI transcript display
function clearTranscriptDisplay() {
    if (isRecording) {
        if (!confirm('Clear the live console view? (Active session recording will not be stopped)')) {
            return;
        }
    }
    
    transcriptContainer.innerHTML = `
        <div class="empty-state">
            <i data-lucide="message-square" class="empty-icon"></i>
            <p>Console cleared.</p>
        </div>
    `;
    lucide.createIcons();
}
