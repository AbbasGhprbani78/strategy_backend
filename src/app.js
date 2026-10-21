const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cors = require("cors");
const errorHandler = require("./middleware/errorHandler");
const authRouter = require("./routes/auth");
const companyUserRouter = require("./routes/company/companyUserRoutes");
const profileRouter = require("./routes/profileRoutes");
const analysisRouter = require("./routes/analysisForm");
const projectRouter = require("./routes/projectRoutes");
const configRoutes = require("./routes/configRoutes");
const followupRoutes = require("./routes/followup");
const notificationRoutes = require("./routes/notificationRoutes");
const commentRoutes = require("./routes/comment");
const insightRoutes = require("./routes/insightRoutes");
const IndustryInsightRoutes = require("./routes/IndustryInsightRoutes");
const featuredanalysisRoutes = require("./routes/featuredanalysisRoutes");
const analysiscategories = require("./routes/analysisCategoriesRoutes");
const bookmarkRoutes = require("./routes/bookmarkRoutes");
const illustratedRoutes = require("./routes/illustratedRoutes");
const chatRoutes = require("./routes/chat");
const strategyPlanRoutes = require("./routes/strategyPlanRoutes");
const strategyMonitoringRoutes = require("./routes/strategyMonitoringRoutes");
const projectPlanRoutes = require("./routes/projectPlanRoutes");
const projectPlanActionRoutes = require("./routes/projectPlanActionRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const inboxRoutes = require("./routes/inboxRoutes");


const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 300,
  message: "زیادی تلاش کردی! لطفاً بعداً امتحان کن.",
  standardHeaders: true,
  legacyHeaders: false,
});

const app = express();
app.set("trust proxy", 1);
const allowedOrigins = [
  "http://localhost:5173",
  "http://185.237.85.53",
  "https://185.237.85.53",
  "http://strategy.ratorai.com",
  "https://strategy.ratorai.com",
  "https://strategy.ratorai.com"
];

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "30mb" }));
app.use(cookieParser());
app.use(helmet());
app.use(limiter);
app.use(express.urlencoded({ limit: "30mb", extended: true }));

app.use(
  "/images",
  express.static(path.resolve(__dirname, "..", "public", "images")),
);

app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

app.get("/test", (req, res) => res.send("OK"));

app.use("/api/auth", authRouter);
app.use("/api/analysis", analysisRouter);
app.use("/api/companyuser", companyUserRouter);
app.use("/api/profile", profileRouter);
app.use("/api/project", projectRouter);
app.use("/api/config", configRoutes);
app.use("/api/follow-up", followupRoutes);
app.use("/api/notification", notificationRoutes);
app.use("/api/comment", commentRoutes);
app.use("/api/insight", insightRoutes);
app.use("/api/industryinsight", IndustryInsightRoutes);
app.use("/api/featuredanalysis", featuredanalysisRoutes);
app.use("/api/analysis-categories", analysiscategories);
app.use("/api/bookmark", bookmarkRoutes);
app.use("/api/illustrated", illustratedRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/strategy-plans", strategyPlanRoutes);
app.use("/api/strategy", strategyMonitoringRoutes);
app.use("/api/project-plans", projectPlanRoutes);
app.use("/api/project-plan-actions", projectPlanActionRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/inbox", inboxRoutes);


app.use((req, res) => {
  console.log("This path is not found:", req.path);
  return res.status(404).json({
    message: "404! مسیر یافت نشد. لطفاً مسیر/متد را دوباره بررسی کنید.",
  });
});

app.use(errorHandler);

module.exports = app;
