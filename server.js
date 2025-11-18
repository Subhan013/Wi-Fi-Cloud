import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import bodyParser from "body-parser";
import session from "express-session";
import cors from "cors";
import { fileURLToPath } from "url";
import requestIp from "request-ip";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 5000;

// Middlewares
app.use(cors());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads"))); // serve uploaded files
app.set("view engine", "ejs");

app.use(
  session({
    secret: "secret-key",
    resave: false,
    saveUninitialized: true,
  })
);

// Get user public IP and convert IPv6 loopback or IPv4-mapped to normal IPv4
app.use((req, res, next) => {
  let ip = requestIp.getClientIp(req);
  if (ip === "::1") {
    ip = "127.0.0.1"; // local IPv4
  } else if (ip.startsWith("::ffff:")) {
    ip = ip.split("::ffff:")[1]; // IPv4-mapped
  }
  req.clientIp = ip;
  next();
});

// File upload setup
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const folder = path.join(__dirname, "uploads", req.session.networkID);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    cb(null, folder);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "_" + file.originalname);
  },
});

const upload = multer({ storage });

// Load network DB
const dbPath = path.join(__dirname, "data", "networks.json");
if (!fs.existsSync(dbPath)) {
  fs.writeFileSync(dbPath, JSON.stringify([]));
}

const loadDB = () => JSON.parse(fs.readFileSync(dbPath));
const saveDB = (db) => fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));

// ROUTES

// Home / landing
app.get("/", (req, res) => {
  const ip = req.clientIp;
  const db = loadDB();
  const network = db.find((n) => n.ip === ip);

  if (network) {
    res.redirect("/login");
  } else {
    res.render("index", { ip });
  }
});

// Create password for new IP network
app.post("/create-password", (req, res) => {
  const { password } = req.body;
  const ip = req.clientIp;
  const db = loadDB();

  if (db.find((n) => n.ip === ip)) {
    return res.send("Network already exists. Go to login.");
  }

  const newNetwork = {
    id: Date.now().toString(),
    ip,
    password,
  };

  db.push(newNetwork);
  saveDB(db);

  req.session.networkID = newNetwork.id;
  res.redirect("/home");
});

// Login page
app.get("/login", (req, res) => {
  const ip = req.clientIp; // get IP
  res.render("login", { ip });
});

// API to get current files for the network
app.get("/api/files", (req, res) => {
    if (!req.session.networkID) return res.status(401).send([]);
    
    const folder = path.join(__dirname, "uploads", req.session.networkID);
    let files = [];
    
    if (fs.existsSync(folder)) {
      files = fs.readdirSync(folder);
    }
    
    res.json(files);
  });
  

// Handle login form submission
app.post("/login", (req, res) => {
  const { password } = req.body;
  const ip = req.clientIp;

  const db = loadDB();
  const network = db.find((n) => n.ip === ip);

  if (!network) {
    return res.send("Network not registered yet. Go back and create a password.");
  }

  if (network.password !== password) {
    return res.send("Incorrect password.");
  }

  req.session.networkID = network.id;
  res.redirect("/home");
});

// Home page: show files
app.get("/home", (req, res) => {
    if (!req.session.networkID) return res.redirect("/");
  
    const folder = path.join(__dirname, "uploads", req.session.networkID);
    let files = [];
  
    if (fs.existsSync(folder)) {
      files = fs.readdirSync(folder).map((file) => {
        const stats = fs.statSync(path.join(folder, file));
        return {
          name: file,
          sizeKB: Math.round(stats.size / 1024),
          uploadTime: stats.birthtime.toLocaleString(),
        };
      });
    }
  
    res.render("home", { files, ip: req.clientIp });
  });
  

// Delete file
app.post("/delete-file", (req, res) => {
    const { filename } = req.body;
    if (!req.session.networkID) return res.status(401).send("Unauthorized");
  
    const filePath = path.join(__dirname, "uploads", req.session.networkID, filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  
    res.redirect("/home");
  });
  

// Upload file
app.post("/upload", upload.single("file"), (req, res) => {
  res.redirect("/home");
});

// Start server
app.listen(PORT, () => {
  console.log("Server running on port", PORT);
});
