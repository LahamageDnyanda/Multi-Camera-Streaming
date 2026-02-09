import React, { useRef, useState, useEffect } from "react";
import socket from "../services/signaling";
import "./VideoGrid.css";

export default function CameraMode() {
  const videoRef = useRef();
  const [stream, setStream] = useState(null);
  const peerConnections = useRef({});

  useEffect(() => {
    console.log("[CameraMode] useEffect running");

    // FIX: Moved handleWatcher inside useEffect to correctly access the 'stream' state
    function handleWatcher(id) {
      console.log(`[CameraMode] handleWatcher called for viewer: ${id}`);
      
      // If the camera isn't started yet, we can't negotiate
      if (!stream) {
        console.warn("[CameraMode] Watcher joined but local stream is not ready.");
        return;
      }

      console.log(`[CameraMode] Creating peer connection for: ${id}`);
      const pc = new RTCPeerConnection({ 
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }] 
      });
      
      peerConnections.current[id] = pc;

      // Add local tracks to the connection
      stream.getTracks().forEach(track => {
        pc.addTrack(track, stream);
        console.log(`[CameraMode] Added track (${track.kind}) for viewer: ${id}`);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", id, event.candidate);
        }
      };

      // Create and send offer to the new viewer
      pc.createOffer()
        .then(offer => pc.setLocalDescription(offer))
        .then(() => {
          console.log(`[CameraMode] Sending offer to viewer: ${id}`);
          socket.emit("offer", id, pc.localDescription);
        })
        .catch(err => console.error("[CameraMode] Offer error:", err));
    }

    // REGISTER SIGNALING LISTENERS
    socket.on("watcher", handleWatcher);

    socket.on("answer", (id, description) => {
      console.log(`[CameraMode] Received answer from: ${id}`);
      peerConnections.current[id]?.setRemoteDescription(new RTCSessionDescription(description))
        .catch(err => console.error("[CameraMode] Remote description error:", err));
    });

    socket.on("ice-candidate", (id, candidate) => {
      console.log(`[CameraMode] Received candidate from: ${id}`);
      if (candidate) {
        peerConnections.current[id]?.addIceCandidate(new RTCIceCandidate(candidate))
          .catch(err => console.error("[CameraMode] Add ICE error:", err));
      }
    });

    socket.on("disconnectPeer", (id) => {
      console.log(`[CameraMode] Peer disconnected: ${id}`);
      if (peerConnections.current[id]) {
        peerConnections.current[id].close();
        delete peerConnections.current[id];
      }
    });

    // CLEANUP
    return () => {
      socket.off("watcher");
      socket.off("answer");
      socket.off("ice-candidate");
      socket.off("disconnectPeer");
      // Close all active connections when component unmounts
      Object.values(peerConnections.current).forEach(pc => pc.close());
    };
  }, [stream]); // FIX: Re-run effect when 'stream' changes so handleWatcher uses the live stream

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ 
        video: true, 
        audio: true 
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      console.log("[CameraMode] Camera started.");
      
      // Notify the server that we are the broadcaster
      socket.emit("broadcaster");
    } catch (err) {
      console.error("[CameraMode] Media error:", err);
      alert('Camera access denied or not found.');
    }
  };

  return (
    <div className="video-grid-container">
      <div className="video-frame" style={{ width: "800px", height: "450px" }}>
        <video 
          ref={videoRef} 
          autoPlay 
          playsInline 
          muted // Keep local preview muted to avoid audio feedback
          style={{ width: "100%", height: "100%", objectFit: "cover" }} 
        />
      </div>
      <div className="controls">
        <button onClick={startCamera}>Start Camera</button>
      </div>
    </div>
  );
}