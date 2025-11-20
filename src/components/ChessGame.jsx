"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { 
    toChessNotation, 
    getLegalMoves, 
    getAllLegalMoves, 
    isKingInCheck 
} from '@/logic/chess-engine'; // Assuming logic folder is at root/src

const ChessGame = () => {
  const mountRef = useRef(null);
  const [selectedPiece, setSelectedPiece] = useState(null);
  const [currentTurn, setCurrentTurn] = useState('white');
  const [gameState, setGameState] = useState(initializeBoard());
  const [capturedPieces, setCapturedPieces] = useState({ white: [], black: [] });
  const [moveHistory, setMoveHistory] = useState([]); 
  const [gameStatus, setGameStatus] = useState('in_progress'); 

  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const piecesRef = useRef({});
  const highlightsRef = useRef([]);
  const raycasterRef = useRef(new THREE.Raycaster());
  const mouseRef = useRef(new THREE.Vector2());
  const animatingCamera = useRef(false);

  function initializeBoard() {
    const board = Array(8).fill(null).map(() => Array(8).fill(null));
    
    // Pawns
    for (let i = 0; i < 8; i++) {
      board[1][i] = { type: 'pawn', color: 'black' };
      board[6][i] = { type: 'pawn', color: 'white' };
    }
    
    // Other pieces
    const backRow = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
    for (let i = 0; i < 8; i++) {
      board[0][i] = { type: backRow[i], color: 'black' };
      board[7][i] = { type: backRow[i], color: 'white' };
    }
    
    return board;
  }

  useEffect(() => {
    if (!mountRef.current) return;

    // Scene setup
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a2e);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(
      45,
      mountRef.current.clientWidth / mountRef.current.clientHeight,
      0.1,
      1000
    );
    camera.position.set(0, 12, 12);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight);
    renderer.shadowMap.enabled = true;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 5);
    directionalLight.castShadow = true;
    scene.add(directionalLight);

    // Create board
    createBoard(scene);
    
    // Create pieces
    updatePieces(scene, gameState); 

    // Animation loop
    let animationId;
    const animate = () => {
      animationId = requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    // Handle window resize
    const handleResize = () => {
      if (!mountRef.current) return;
      camera.aspect = mountRef.current.clientWidth / mountRef.current.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mountRef.current.clientWidth, mountRef.current.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    // Cleanup
    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationId);
      mountRef.current?.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, []);
  
  useEffect(() => {
    if (cameraRef.current) {
      animateCameraFlip(currentTurn);
    }
  }, [currentTurn]);

  function animateCameraFlip(turn) {
    if (!cameraRef.current || animatingCamera.current) return;
    
    animatingCamera.current = true;
    const camera = cameraRef.current;
    const duration = 1000;
    const startTime = Date.now();
    
    const startPos = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    
    const targetPos = turn === 'white' 
      ? { x: 0, y: 12, z: 12 }
      : { x: 0, y: 12, z: -12 };
    
    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      const eased = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      
      camera.position.x = startPos.x + (targetPos.x - startPos.x) * eased;
      camera.position.y = startPos.y + (targetPos.y - startPos.y) * eased;
      camera.position.z = startPos.z + (targetPos.z - startPos.z) * eased;
      
      camera.lookAt(0, 0, 0);
      
      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        animatingCamera.current = false;
      }
    };
    
    animate();
  }

  function createBoard(scene) {
    const boardGroup = new THREE.Group();
    
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const geometry = new THREE.BoxGeometry(1, 0.2, 1);
        const color = (row + col) % 2 === 0 ? 0xeeeed2 : 0x769656;
        const material = new THREE.MeshStandardMaterial({ color });
        const square = new THREE.Mesh(geometry, material);
        
        square.position.set(col - 3.5, -0.1, row - 3.5);
        square.receiveShadow = true;
        square.userData = { row, col, type: 'square' };
        
        boardGroup.add(square);
      }
    }
    
    scene.add(boardGroup);
  }

  function createPiece(type, color, row, col) {
    const group = new THREE.Group();
    const pieceMaterial = new THREE.MeshStandardMaterial({
      color: color === 'white' ? 0xe0e0e0 : 0x404040, 
      metalness: 0.3, 
      roughness: 0.6, 
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: color === 'white' ? 0xffffff : 0x333333,
      metalness: 0.5,
      roughness: 0.4,
    });

    // Base for all pieces
    const baseGeometry = new THREE.CylinderGeometry(0.4, 0.5, 0.2, 32);
    const base = new THREE.Mesh(baseGeometry, pieceMaterial);
    base.position.y = -0.1; 
    group.add(base);

    // Common body for most pieces (will be removed/replaced for Rook and Knight)
    const bodyGeometry = new THREE.CylinderGeometry(0.3, 0.4, 0.6, 32);
    const body = new THREE.Mesh(bodyGeometry, pieceMaterial);
    body.position.y = 0.2;
    group.add(body);

    if (type === 'pawn') {
      const pawnHead = new THREE.SphereGeometry(0.3, 32, 16);
      const headMesh = new THREE.Mesh(pawnHead, pieceMaterial);
      headMesh.position.y = 0.7;
      group.add(headMesh);

      const neckGeometry = new THREE.CylinderGeometry(0.15, 0.2, 0.2, 16);
      const neckMesh = new THREE.Mesh(neckGeometry, pieceMaterial);
      neckMesh.position.y = 0.5;
      group.add(neckMesh);
    } else if (type === 'rook') {
      group.remove(body); 

      const rookBodyGeometry = new THREE.CylinderGeometry(0.35, 0.35, 1.0, 32);
      const rookBody = new THREE.Mesh(rookBodyGeometry, pieceMaterial);
      rookBody.position.y = 0.4;
      group.add(rookBody);
      
      const topGeometry = new THREE.BoxGeometry(0.8, 0.2, 0.8);
      const topMesh = new THREE.Mesh(topGeometry, pieceMaterial);
      topMesh.position.y = 0.9;
      group.add(topMesh);

      const battlementsGeometry = new THREE.BoxGeometry(0.15, 0.15, 0.15);
      // Create battlements
      for (let i = 0; i < 4; i++) {
        const battlement = new THREE.Mesh(battlementsGeometry, pieceMaterial);
        battlement.position.set(
          0.3 * Math.cos(i * Math.PI / 2 + Math.PI / 4), 
          1.05,
          0.3 * Math.sin(i * Math.PI / 2 + Math.PI / 4)
        );
        group.add(battlement);
      }
    } else if (type === 'knight') {
      group.remove(body); 

      const neckGeometry = new THREE.CylinderGeometry(0.2, 0.3, 0.6, 16);
      const neckMesh = new THREE.Mesh(neckGeometry, pieceMaterial);
      neckMesh.position.y = 0.4;
      neckMesh.rotation.z = Math.PI / 8; 
      group.add(neckMesh);

      const headGeometry = new THREE.SphereGeometry(0.3, 16, 16, 0, Math.PI); 
      const headMesh = new THREE.Mesh(headGeometry, pieceMaterial);
      headMesh.position.set(0.3, 0.8, 0);
      headMesh.rotation.y = -Math.PI / 2;
      group.add(headMesh);

      const snoutGeometry = new THREE.ConeGeometry(0.15, 0.3, 8);
      const snoutMesh = new THREE.Mesh(snoutGeometry, pieceMaterial);
      snoutMesh.position.set(0.5, 0.8, 0);
      snoutMesh.rotation.z = Math.PI / 2;
      group.add(snoutMesh);
    } else if (type === 'bishop') {
      const midGeometry = new THREE.CylinderGeometry(0.25, 0.3, 0.4, 32);
      const midMesh = new THREE.Mesh(midGeometry, pieceMaterial);
      midMesh.position.y = 0.6;
      group.add(midMesh);

      const headGeometry = new THREE.SphereGeometry(0.3, 32, 16);
      const headMesh = new THREE.Mesh(headGeometry, pieceMaterial);
      headMesh.position.y = 0.8;
      group.add(headMesh);

      // Simulate the slit
      const slitGeometry = new THREE.BoxGeometry(0.1, 0.6, 0.4);
      const slitMesh = new THREE.Mesh(slitGeometry, new THREE.MeshBasicMaterial({ color: 0x000000 }));
      slitMesh.position.set(0, 0.8, 0);
      group.add(slitMesh);

      const collarGeometry = new THREE.TorusGeometry(0.25, 0.05, 16, 32);
      const collarMesh = new THREE.Mesh(collarGeometry, pieceMaterial);
      collarMesh.position.y = 0.4;
      collarMesh.rotation.x = Math.PI / 2;
      group.add(collarMesh);
    } else if (type === 'queen') {
      const midGeometry = new THREE.CylinderGeometry(0.25, 0.3, 0.5, 32);
      const midMesh = new THREE.Mesh(midGeometry, pieceMaterial);
      midMesh.position.y = 0.6;
      group.add(midMesh);

      const topCylinderGeometry = new THREE.CylinderGeometry(0.2, 0.25, 0.2, 32);
      const topCylinderMesh = new THREE.Mesh(topCylinderGeometry, pieceMaterial);
      topCylinderMesh.position.y = 0.95;
      group.add(topCylinderMesh);

      const sphereTipGeometry = new THREE.SphereGeometry(0.15, 32, 16);
      const sphereTipMesh = new THREE.Mesh(sphereTipGeometry, accentMaterial);
      sphereTipMesh.position.y = 1.1;
      group.add(sphereTipMesh);

      const crownSpikeGeometry = new THREE.ConeGeometry(0.1, 0.2, 8);
      for (let i = 0; i < 6; i++) {
        const spike = new THREE.Mesh(crownSpikeGeometry, pieceMaterial);
        spike.position.set(
          0.2 * Math.cos(i * Math.PI / 3),
          1.05,
          0.2 * Math.sin(i * Math.PI / 3)
        );
        group.add(spike);
      }
    } else if (type === 'king') {
      const midGeometry = new THREE.CylinderGeometry(0.25, 0.3, 0.6, 32);
      const midMesh = new THREE.Mesh(midGeometry, pieceMaterial);
      midMesh.position.y = 0.6;
      group.add(midMesh);

      const topCylinderGeometry = new THREE.CylinderGeometry(0.2, 0.25, 0.2, 32);
      const topCylinderMesh = new THREE.Mesh(topCylinderGeometry, pieceMaterial);
      topCylinderMesh.position.y = 1.05;
      group.add(topCylinderMesh);

      const crossV = new THREE.BoxGeometry(0.1, 0.4, 0.1);
      const crossH = new THREE.BoxGeometry(0.3, 0.1, 0.1);
      const crossVMesh = new THREE.Mesh(crossV, accentMaterial);
      const crossHMesh = new THREE.Mesh(crossH, accentMaterial);
      crossVMesh.position.y = 1.25;
      crossHMesh.position.y = 1.25;
      group.add(crossVMesh);
      group.add(crossHMesh);
    }
    
    group.position.set(col - 3.5, 0.5, row - 3.5);
    group.userData = { type, color, row, col, isPiece: true };
    
    // Enable shadow casting for all children
    group.children.forEach(child => {
      child.castShadow = true;
    });

    return group;
  }

  function updatePieces(scene, board) {
    // DISPOSE AND REMOVE ALL EXISTING PIECES
    Object.values(piecesRef.current).forEach(piece => {
        if (piece.children) {
            piece.children.forEach(child => {
                if (child.geometry) child.geometry.dispose();
                if (Array.isArray(child.material)) {
                    child.material.forEach(material => material.dispose());
                } else if (child.material) {
                    child.material.dispose();
                }
            });
        }
        scene.remove(piece);
    });
    piecesRef.current = {};
    
    // CREATE AND ADD NEW PIECES
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = board[row][col];
        if (piece) {
          const pieceMesh = createPiece(piece.type, piece.color, row, col);
          scene.add(pieceMesh);
          piecesRef.current[`${row}-${col}`] = pieceMesh;
        }
      }
    }
  }

  function animatePieceMove(pieceMesh, targetRow, targetCol, onComplete) {
    if (!pieceMesh) return onComplete();

    const duration = 200; 
    const startTime = Date.now();

    const targetX = targetCol - 3.5;
    const targetZ = targetRow - 3.5;
    const startPos = pieceMesh.position.clone();
    
    const midY = startPos.y + 0.3; 
    const targetY = 0.5; 

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      const eased = progress < 0.5 
        ? 2 * progress * progress 
        : 1 - Math.pow(-2 * progress + 2, 2) / 2;

      pieceMesh.position.x = startPos.x + (targetX - startPos.x) * eased;
      pieceMesh.position.z = startPos.z + (targetZ - startPos.z) * eased;

      if (progress < 0.5) {
        pieceMesh.position.y = startPos.y + (midY - startPos.y) * (progress * 2);
      } else {
        pieceMesh.position.y = midY + (targetY - midY) * ((progress - 0.5) * 2);
      }

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        pieceMesh.position.set(targetX, targetY, targetZ);
        onComplete();
      }
    };
    
    animate();
  }

  function highlightMoves(moves) {
    // Clear previous highlights with null check
    if (highlightsRef.current && sceneRef.current) {
      highlightsRef.current.forEach(h => sceneRef.current.remove(h));
    }
    highlightsRef.current = [];
    
    if (!sceneRef.current) return;
    
    moves.forEach(([row, col]) => {
      const geometry = new THREE.RingGeometry(0.3, 0.4, 32);
      const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
      const ring = new THREE.Mesh(geometry, material);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(col - 3.5, 0.11, row - 3.5);
      ring.userData = { type: 'highlight', row, col };
      sceneRef.current.add(ring);
      highlightsRef.current.push(ring);
    });
  }

  function performMove(selectedPiece, targetRow, targetCol) {
    if (gameStatus !== 'in_progress') return; 

    const oldKey = `${selectedPiece.row}-${selectedPiece.col}`;
    const newKey = `${targetRow}-${targetCol}`;
    const pieceMesh = piecesRef.current[oldKey];
    
    // 1. Remove captured piece (if any)
    const capturedPiece = gameState[targetRow][targetCol]; 
    if (capturedPiece) {
        const capturedMesh = piecesRef.current[newKey];
        if (capturedMesh && sceneRef.current) {
            sceneRef.current.remove(capturedMesh);
            if (capturedMesh.children) {
                capturedMesh.children.forEach(child => {
                    if (child.geometry) child.geometry.dispose();
                    if (Array.isArray(child.material)) {
                        child.material.forEach(material => material.dispose());
                    } else if (child.material) {
                        child.material.dispose();
                    }
                });
            }
        }
        delete piecesRef.current[newKey]; 
    }

    // 2. Animate the moving piece. State update happens *after* animation.
    animatePieceMove(pieceMesh, targetRow, targetCol, () => {
        const newBoard = gameState.map(r => [...r]);
        const movedPiece = newBoard[selectedPiece.row][selectedPiece.col];
        const isPromotion = movedPiece.type === 'pawn' && (targetRow === 0 || targetRow === 7);

        // Update Board State
        newBoard[targetRow][targetCol] = movedPiece;
        newBoard[selectedPiece.row][selectedPiece.col] = null;
        
        // Basic pawn promotion (auto-promote to queen)
        if (isPromotion) {
          newBoard[targetRow][targetCol].type = 'queen'; 
        }
        
        // Update Three.js piece references and metadata
        delete piecesRef.current[oldKey]; 
        piecesRef.current[newKey] = pieceMesh;
        pieceMesh.userData.row = targetRow;
        pieceMesh.userData.col = targetCol;

        // If promoted, the piece mesh needs to be replaced entirely
        if (isPromotion) {
            sceneRef.current.remove(pieceMesh);
            const newPieceMesh = createPiece('queen', movedPiece.color, targetRow, targetCol);
            sceneRef.current.add(newPieceMesh);
            piecesRef.current[newKey] = newPieceMesh;
        }

        // --- Post-Move Logic (using imported functions) ---
        const nextTurn = currentTurn === 'white' ? 'black' : 'white';
        
        // Check for game end conditions after the move
        const allNextMoves = getAllLegalMoves(newBoard, nextTurn);
        let status = 'in_progress';
        let check = isKingInCheck(newBoard, nextTurn);

        if (allNextMoves.length === 0) {
            if (check) {
                status = currentTurn === 'white' ? 'white_win_checkmate' : 'black_win_checkmate';
            } else {
                status = 'stalemate';
            }
        } else if (check) {
            status = 'check';
        }


        // Record Move for History
        const move = {
            from: toChessNotation(selectedPiece.row, selectedPiece.col),
            to: toChessNotation(targetRow, targetCol),
            piece: movedPiece.type,
            color: movedPiece.color,
            capture: capturedPiece ? capturedPiece.type : null,
            promotion: isPromotion ? 'queen' : null,
            check: check,
            status: status,
        };
        setMoveHistory(prev => [...prev, move]);
        
        // Update Captured Pieces State
        if (capturedPiece) {
          setCapturedPieces(prev => ({
            ...prev,
            [capturedPiece.color]: [...prev[capturedPiece.color], capturedPiece.type]
          }));
        }
        
        // Final State Updates
        setGameState(newBoard);
        setCurrentTurn(nextTurn);
        setSelectedPiece(null);
        highlightMoves([]);
        setGameStatus(status);
    });
  }


  const handleClick = (event) => {
    if (!mountRef.current || animatingCamera.current || gameStatus !== 'in_progress') return;
    
    const rect = mountRef.current.getBoundingClientRect();
    mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    
    raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
    const intersects = raycasterRef.current.intersectObjects(sceneRef.current.children, true);
    
    if (intersects.length > 0) {
      let clickedObject = intersects[0].object;
      let pieceOrSquare = null;

      while (clickedObject && !pieceOrSquare) {
        if (clickedObject.userData.isPiece || clickedObject.userData.type === 'square' || clickedObject.userData.type === 'highlight') {
          pieceOrSquare = clickedObject;
        }
        clickedObject = clickedObject.parent;
      }

      if (!pieceOrSquare) return; 

      if (pieceOrSquare.userData.isPiece) {
        // Case: Clicked a Piece
        const { row: targetRow, col: targetCol, color: pieceColor } = pieceOrSquare.userData;
        
        if (selectedPiece) {
          // Case 1: Piece is already selected
          if (pieceColor !== currentTurn) {
            // Case 1a: Clicked an **opponent's piece** -> Attempt CAPTURE
            const moves = getLegalMoves(selectedPiece.row, selectedPiece.col, gameState);
            const isLegalMove = moves.some(([r, c]) => r === targetRow && c === targetCol);
            
            if (isLegalMove) {
              performMove(selectedPiece, targetRow, targetCol);
            }
          } else {
            // Case 1b: Clicked a **friendly piece** -> RESELECT or DESELECT
            if (selectedPiece.row !== targetRow || selectedPiece.col !== targetCol) {
              setSelectedPiece({ row: targetRow, col: targetCol });
              const moves = getLegalMoves(targetRow, targetCol, gameState);
              highlightMoves(moves);
            } else {
              // Clicking the same piece -> Deselect
              setSelectedPiece(null);
              highlightMoves([]);
            }
          }
        } else if (pieceColor === currentTurn) {
          // Case 2: No piece selected, clicked a **friendly piece** -> SELECT
          setSelectedPiece({ row: targetRow, col: targetCol });
          const moves = getLegalMoves(targetRow, targetCol, gameState);
          highlightMoves(moves);
        }
      } else if (pieceOrSquare.userData.type === 'square' || pieceOrSquare.userData.type === 'highlight') {
        // Case 3: Clicked an empty square or highlight
        if (selectedPiece) {
          const { row: targetRow, col: targetCol } = pieceOrSquare.userData;
          const moves = getLegalMoves(selectedPiece.row, selectedPiece.col, gameState);
          
          const isLegalMove = moves.some(([r, c]) => r === targetRow && c === targetCol);
          
          if (isLegalMove) {
            performMove(selectedPiece, targetRow, targetCol);
          } else {
            // Clicked an illegal square -> Deselect
            setSelectedPiece(null);
            highlightMoves([]);
          }
        }
      }
    }
  };

  const getStatusText = () => {
    switch(gameStatus) {
        case 'in_progress':
            return `Current Turn: ${currentTurn.charAt(0).toUpperCase() + currentTurn.slice(1)}`;
        case 'check':
            return `${currentTurn.charAt(0).toUpperCase() + currentTurn.slice(1)} is in CHECK!`;
        case 'white_win_checkmate':
            return 'WHITE WINS by CHECKMATE!';
        case 'black_win_checkmate':
            return 'BLACK WINS by CHECKMATE!';
        case 'stalemate':
            return 'STALEMATE! Game is a draw.';
        default:
            return 'Game Over';
    }
  };

  return (
    <div className="w-full h-screen flex flex-col bg-gray-900">
      <div className="bg-gray-800 p-4 text-white text-center">
        <h1 className="text-2xl font-bold">3D Chess</h1>
        <p className="text-lg mt-2">
            <span className={`font-semibold capitalize ${gameStatus === 'check' ? 'text-red-500' : ''}`}>
                {getStatusText()}
            </span>
        </p>
        
        <div className="flex justify-center gap-8 mt-3 text-sm">
          <div>
            <p className="font-semibold mb-1">White Captured:</p>
            <p className="text-gray-300">
              {capturedPieces.black.length > 0 ? capturedPieces.black.join(', ') : 'None'}
            </p>
          </div>
          <div>
            <p className="font-semibold mb-1">Black Captured:</p>
            <p className="text-gray-300">
              {capturedPieces.white.length > 0 ? capturedPieces.white.join(', ') : 'None'}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <h3 className="font-semibold text-base mb-1">Move History ({moveHistory.length} moves)</h3>
          <div className="h-12 overflow-y-auto bg-gray-700 p-2 rounded text-left text-xs">
            {moveHistory.length > 0 ? moveHistory.map((move, index) => (
              <span key={index} className="mr-2">
                {index % 2 === 0 ? <strong className="text-yellow-400">{(index / 2) + 1}.</strong> : ''} 
                {move.piece.charAt(0).toUpperCase()}{move.from}-{move.to}
                {move.capture ? 'x' : ''}
                {move.promotion ? `=${move.promotion.toUpperCase().charAt(0)}` : ''}
                {move.check && move.status !== 'checkmate' ? '+' : ''}
                {move.status.includes('checkmate') ? '#' : ''}
                {index % 2 === 1 ? <br/> : ' '}
              </span>
            )) : 'Game in progress...'}
          </div>
        </div>
      </div>
      <div 
        ref={mountRef} 
        className={`flex-1 ${gameStatus === 'in_progress' ? 'cursor-pointer' : 'cursor-not-allowed'}`}
        onClick={handleClick}
      />
      <div className="bg-gray-800 p-4 text-white text-center text-sm">
        {gameStatus === 'in_progress' 
            ? 'Click on a piece to select it, then click on a highlighted square to move.'
            : 'GAME OVER. Refresh to start a new game.'
        }
      </div>
    </div>
  );
};

export default ChessGame;