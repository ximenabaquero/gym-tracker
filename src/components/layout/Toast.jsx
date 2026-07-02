import { useGym } from "../../context/GymContext.jsx";
import styles from "./Toast.module.css";

export default function Toast() {
  const { toast } = useGym();
  if (!toast) return null;
  return <div className={"toast " + styles.toast}>{toast}</div>;
}
