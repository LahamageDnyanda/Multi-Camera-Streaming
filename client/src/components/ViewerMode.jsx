import React, { useEffect, useRef, useState } from "react";
import socket from "../services/signaling";
import "./VideoGrid.css";

export default function ViewerMode() {
  const [streams, setStreams] = useState([]);
  const pcs = useRef({});

  useEffect(() => {
    // 1. Listen for WebRTC Offers from Broadcasters
    socket.on("offer", async (id, description) => {
      console.log(`[ViewerMode] Received offer from broadcaster (${id})`);
      
      const pc = new RTCPeerConnection({ 
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }] 
      });
      pcs.current[id] = pc;

      // Handle incoming video/audio tracks
      pc.ontrack = (event) => {
        console.log(`[ViewerMode] Received track from broadcaster (${id})`);
        setStreams((prev) => {
          if (prev.some(s => s.id === id)) return prev;
          return [...prev, { id, stream: event.streams[0] }];
        });
      };

      // Send local ICE candidates to the broadcaster
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", id, event.candidate);
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(description));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        
        console.log(`[ViewerMode] Sending answer to broadcaster (${id})`);
        socket.emit("answer", id, pc.localDescription);
      } catch (err) {
        console.error("[ViewerMode] Error during signaling:", err);
      }
    });

    // 2. Global ICE Candidate Listener (FIX: Moved outside of 'offer')
    socket.on("ice-candidate", (id, candidate) => {
      const pc = pcs.current[id];
      if (pc && candidate) {
        console.log(`[ViewerMode] Adding ICE candidate from broadcaster (${id})`);
        pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(console.error);
      }
    });

    // 3. Handle a Broadcaster starting AFTER the viewer has already joined
    socket.on("broadcaster", () => {
      console.log("[ViewerMode] New broadcaster detected, re-emitting watcher");
      socket.emit("watcher");
    });

    socket.on("disconnectPeer", (id) => {
      console.log(`[ViewerMode] Peer disconnected (${id})`);
      if (pcs.current[id]) {
        pcs.current[id].close();
        delete pcs.current[id];
      }
      setStreams((prev) => prev.filter(s => s.id !== id));
    });

    // Initial join attempt
    socket.emit("watcher");

    return () => {
      socket.off("offer");
      socket.off("ice-candidate");
      socket.off("broadcaster");
      socket.off("disconnectPeer");
      Object.values(pcs.current).forEach(pc => pc.close());
    };
  }, []);

  return (
    <div className="video-grid-container">
      <div className="video-grid">
        {streams.map(({ id, stream }) => (
          <div className="video-frame" key={id}>
            <video
              autoPlay
              playsInline
              muted // FIX: Necessary for many browsers to allow the feed to play automatically
              ref={el => { if (el) el.srcObject = stream; }}
              style={{ width: "100%", height: "100%", backgroundColor: "black" }}
            />
          </div>
        ))}
      </div>
      <div className="controls">
        <span>{streams.length} stream(s) connected</span>
      </div>
    </div>
  );
}